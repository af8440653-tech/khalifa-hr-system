import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const TIME_ZONE = "Africa/Cairo";
const METHOD_ID = 5; // Egyptian General Authority of Survey
const LATITUDE = 29.991;
const LONGITUDE = 31.140;

const PRAYERS = [
  { key: "fajr", apiKey: "Fajr", name: "الفجر", body: "يا بطل، اترك ما في يدك دقائق وأقبل على صلاة الفجر. ربنا يتقبل منك." },
  { key: "dhuhr", apiKey: "Dhuhr", name: "الظهر", body: "استراحة مباركة… صلّي الظهر وخد وقتك مع ربنا. ربنا يبارك لك في يومك." },
  { key: "asr", apiKey: "Asr", name: "العصر", body: "متنساش صلاة العصر؛ خليها محطة تجدد بيها نشاطك وبركة يومك." },
  { key: "maghrib", apiKey: "Maghrib", name: "المغرب", body: "حان وقت المغرب… صلّي واطلب من ربنا القبول والبركة." },
  { key: "isha", apiKey: "Isha", name: "العشاء", body: "اختم يومك بصلاة العشاء، وربنا يجعلها راحة لقلبك." },
] as const;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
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
  const hour = Number(value.hour);
  const minute = Number(value.minute);
  return {
    date: `${value.year}-${value.month}-${value.day}`,
    apiDate: `${value.day}-${value.month}-${value.year}`,
    minuteOfDay: hour * 60 + minute,
    displayTime: `${value.hour}:${value.minute}`,
  };
}

function parsePrayerMinute(value: unknown): number | null {
  const match = String(value ?? "").match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) ||
      hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
}

function normalizeTimings(raw: Record<string, unknown>) {
  const timings: Record<string, string> = {};
  for (const prayer of PRAYERS) {
    const match = String(raw[prayer.apiKey] ?? "").match(/(\d{1,2}:\d{2})/);
    if (!match || parsePrayerMinute(match[1]) === null) {
      throw new Error(`Invalid AlAdhan timing for ${prayer.apiKey}`);
    }
    timings[prayer.key] = match[1].padStart(5, "0");
  }
  return timings;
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
      const timings: Record<string, string> = {};
      for (const prayer of PRAYERS) {
        const value = String((cached.timings as Record<string, unknown>)[prayer.key] ?? "");
        if (parsePrayerMinute(value) === null) throw new Error("Invalid cached prayer time");
        timings[prayer.key] = value;
      }
      return timings;
    } catch {
      // Re-fetch invalid cache data rather than send a wrong reminder.
    }
  }

  const endpoint = new URL(`https://api.aladhan.com/v1/timings/${apiDate}`);
  endpoint.searchParams.set("latitude", String(LATITUDE));
  endpoint.searchParams.set("longitude", String(LONGITUDE));
  endpoint.searchParams.set("method", String(METHOD_ID));
  endpoint.searchParams.set("school", "0");

  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(9000),
  });
  if (!response.ok) throw new Error(`AlAdhan returned HTTP ${response.status}`);

  const payload = await response.json();
  if (payload?.code !== 200 || !payload?.data?.timings) {
    throw new Error("AlAdhan prayer-time response is incomplete");
  }

  const timings = normalizeTimings(payload.data.timings);
  const { error: saveError } = await admin
    .from("khalifa_prayer_times_cache")
    .upsert({
      prayer_date: localDate,
      timings,
      method_id: METHOD_ID,
      latitude: LATITUDE,
      longitude: LONGITUDE,
      fetched_at: new Date().toISOString(),
    }, { onConflict: "prayer_date" });
  if (saveError) throw saveError;
  return timings;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const { data: cronSecret, error: secretError } = await admin.rpc(
      "khalifa_get_prayer_cron_secret",
    );
    if (secretError) throw secretError;
    if (!cronSecret || body?.cron_secret !== cronSecret) {
      return json({ error: "Unauthorized scheduler" }, 401);
    }

    const clock = cairoClock();
    const timings = await loadTimings(clock.date, clock.apiDate);

    // A short grace window handles scheduler/network delays. The SQL RPC uses
    // scheduled_notification_log's unique key to prevent duplicate daily alerts.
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
        p_title: `رزان: حان الآن موعد صلاة ${duePrayer.name}`,
        p_body: duePrayer.body,
      },
    );
    if (dispatchError) throw dispatchError;

    return json({
      success: true,
      prayer: duePrayer.key,
      prayerTime: timings[duePrayer.key],
      cairoDate: clock.date,
      cairoTime: clock.displayTime,
      sent: Number(insertedCount ?? 0),
      calculationMethod: METHOD_ID,
      location: "Faisal, Giza, Egypt",
    });
  } catch (error) {
    console.error("prayer-notifications failed:", error);
    return json({
      error: error instanceof Error ? error.message : String(error),
    }, 500);
  }
});
