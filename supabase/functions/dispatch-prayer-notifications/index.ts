import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const METHOD_ID = 5; // Egyptian General Authority of Survey
const CITY = "Giza";
const COUNTRY = "Egypt";
const TIME_ZONE = "Africa/Cairo";

const PRAYERS = [
  {
    key: "fajr",
    apiKey: "Fajr",
    label: "الفجر",
    body: "يا بطل، اترك ما في يدك دقائق وأقبل على صلاة الفجر. ربنا يتقبل منك.",
  },
  {
    key: "dhuhr",
    apiKey: "Dhuhr",
    label: "الظهر",
    body: "استراحة مباركة… صلّي الظهر وخد وقتك مع ربنا. ربنا يبارك لك في يومك.",
  },
  {
    key: "asr",
    apiKey: "Asr",
    label: "العصر",
    body: "متنساش صلاة العصر؛ خليها محطة تجدد بيها نشاطك وبركة يومك.",
  },
  {
    key: "maghrib",
    apiKey: "Maghrib",
    label: "المغرب",
    body: "حان وقت المغرب… صلّي واطلب من ربنا القبول والبركة.",
  },
  {
    key: "isha",
    apiKey: "Isha",
    label: "العشاء",
    body: "اختم يومك بصلاة العشاء، وربنا يجعلها راحة لقلبك.",
  },
] as const;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function cairoClock(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const year = value.year;
  const month = value.month;
  const day = value.day;
  const hour = Number(value.hour);
  const minute = Number(value.minute);
  return {
    date: `${year}-${month}-${day}`,
    apiDate: `${day}-${month}-${year}`,
    minuteOfDay: hour * 60 + minute,
    displayTime: `${value.hour}:${value.minute}`,
  };
}

function parsePrayerMinute(value: unknown): number | null {
  const match = String(value ?? "").match(/(\\d{1,2}):(\\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) ||
      hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return hour * 60 + minute;
}

function normalizeTimings(raw: Record<string, unknown>) {
  const result: Record<string, string> = {};
  for (const prayer of PRAYERS) {
    const match = String(raw[prayer.apiKey] ?? "").match(/(\\d{1,2}:\\d{2})/);
    if (!match || parsePrayerMinute(match[1]) === null) {
      throw new Error(`Invalid AlAdhan timing for ${prayer.apiKey}`);
    }
    result[prayer.key] = match[1].padStart(5, "0");
  }
  return result;
}

async function loadTimings(localDate: string, apiDate: string) {
  const { data: cached, error: cacheError } = await admin
    .from("khalifa_prayer_times_cache")
    .select("timings")
    .eq("prayer_date", localDate)
    .maybeSingle();
  if (cacheError) throw cacheError;

  if (cached?.timings && typeof cached.timings === "object") {
    try {
      const normalized: Record<string, string> = {};
      for (const prayer of PRAYERS) {
        const value = String((cached.timings as Record<string, unknown>)[prayer.key] ?? "");
        if (parsePrayerMinute(value) === null) throw new Error("Invalid cached timing");
        normalized[prayer.key] = value;
      }
      return normalized;
    } catch {
      // Re-fetch malformed cache data rather than sending an incorrect reminder.
    }
  }

  const endpoint = new URL(
    `https://api.aladhan.com/v1/timingsByCity/${apiDate}`,
  );
  endpoint.searchParams.set("city", CITY);
  endpoint.searchParams.set("country", COUNTRY);
  endpoint.searchParams.set("method", String(METHOD_ID));

  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) {
    throw new Error(`AlAdhan request failed with status ${response.status}`);
  }

  const payload = await response.json();
  if (payload?.code !== 200 || !payload?.data?.timings) {
    throw new Error("AlAdhan returned an invalid prayer-times response");
  }
  const timings = normalizeTimings(payload.data.timings);

  const { error: saveError } = await admin
    .from("khalifa_prayer_times_cache")
    .upsert({
      prayer_date: localDate,
      timings,
      method_id: METHOD_ID,
      city: CITY,
      fetched_at: new Date().toISOString(),
    }, { onConflict: "prayer_date" });
  if (saveError) throw saveError;
  return timings;
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { data: settings, error: settingsError } = await admin.rpc(
      "khalifa_get_webpush_config",
    );
    if (settingsError) throw settingsError;

    const expectedSecret = String(settings?.webhook_secret ?? "");
    const receivedSecret = req.headers.get("x-khalifa-cron-secret") ?? "";
    if (!expectedSecret || receivedSecret !== expectedSecret) {
      return json({ error: "Unauthorized scheduler request" }, 401);
    }

    const clock = cairoClock();
    const timings = await loadTimings(clock.date, clock.apiDate);

    // A two-minute grace window protects against short pg_net/Edge Function
    // delays. The database primary key guarantees one notification per prayer/day.
    const duePrayer = PRAYERS.find((prayer) => {
      const target = parsePrayerMinute(timings[prayer.key]);
      return target !== null &&
        clock.minuteOfDay >= target &&
        clock.minuteOfDay <= target + 2;
    });

    if (!duePrayer) {
      return json({
        success: true,
        sent: 0,
        reason: "no-prayer-due",
        cairoDate: clock.date,
        cairoTime: clock.displayTime,
      });
    }

    const { data: insertedCount, error: dispatchError } = await admin.rpc(
      "khalifa_dispatch_prayer_notification",
      {
        p_prayer_date: clock.date,
        p_prayer_key: duePrayer.key,
        p_title: `حان الآن موعد صلاة ${duePrayer.label}`,
        p_body: duePrayer.body,
      },
    );
    if (dispatchError) throw dispatchError;

    return json({
      success: true,
      sent: Number(insertedCount ?? 0),
      prayer: duePrayer.key,
      prayerTime: timings[duePrayer.key],
      cairoDate: clock.date,
      cairoTime: clock.displayTime,
    });
  } catch (error) {
    console.error("dispatch-prayer-notifications failed:", error);
    return json({
      error: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});
