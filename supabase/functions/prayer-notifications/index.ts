import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

const PRAYERS = [
  { key: "Fajr", code: "fajr", name: "الفجر", body: "حان وقت صلاة الفجر. ابدأ يومك بالصلاة، ففيها طمأنينة وبركة." },
  { key: "Dhuhr", code: "dhuhr", name: "الظهر", body: "حان وقت صلاة الظهر. خُد استراحة قصيرة وصلِّ، ربنا يتقبل منك." },
  { key: "Asr", code: "asr", name: "العصر", body: "حان وقت صلاة العصر. لا تؤجل الصلاة، واجعلها راحة لقلبك." },
  { key: "Maghrib", code: "maghrib", name: "المغرب", body: "حان وقت صلاة المغرب. أقبل على الصلاة واذكر الله، ربنا يتقبل." },
  { key: "Isha", code: "isha", name: "العشاء", body: "حان وقت صلاة العشاء. اختم يومك بالصلاة والسكينة، ربنا يتقبل منك." },
];

function cairoParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value || "00";
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    clock: `${value("hour")}:${value("minute")}`,
    apiDate: `${value("day")}-${value("month")}-${value("year")}`,
    weekday: new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", weekday: "long" }).format(date),
  };
}

async function getPrayerTimings(local: ReturnType<typeof cairoParts>) {
  const cached = await admin.from("prayer_time_cache").select("timings").eq("local_date", local.date).maybeSingle();
  if (cached.error) throw cached.error;
  if (cached.data?.timings) return cached.data.timings as Record<string, string>;
  const apiUrl = new URL(`https://api.aladhan.com/v1/timings/${local.apiDate}`);
  apiUrl.searchParams.set("latitude", "29.991");
  apiUrl.searchParams.set("longitude", "31.140");
  apiUrl.searchParams.set("method", "5");
  apiUrl.searchParams.set("school", "0");
  const response = await fetch(apiUrl, { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Prayer times provider returned ${response.status}`);
  const json = await response.json();
  if (json?.code !== 200 || !json?.data?.timings) throw new Error("Prayer times response is incomplete");
  const timings = json.data.timings as Record<string, string>;
  const { error } = await admin.from("prayer_time_cache").upsert({
    local_date: local.date, timings, provider: "AlAdhan · Egypt method 5 · Giza", fetched_at: new Date().toISOString(),
  }, { onConflict: "local_date" });
  if (error) throw error;
  return timings;
}

async function pushToEmployee(employeeId: string, notification: Record<string, unknown>, subscriptions: any[], settings: Record<string, string>) {
  if (!settings.public_key || !settings.private_key) return 0;
  const list = subscriptions.filter((item) => item.employee_id === employeeId);
  if (!list.length) return 0;
  webpush.setVapidDetails("https://af8440653-tech.github.io/khalifa-hr-system/", settings.public_key, settings.private_key);
  let sent = 0;
  const payload = JSON.stringify({
    title: notification.title, body: notification.body, kind: notification.kind,
    created_at: notification.created_at, url: notification.kind === "attendance_reminder" ? "/khalifa-hr-system/employee.html#employeeOfficeAttendanceAction" : "/khalifa-hr-system/employee.html",
    tag: `khalifa-${notification.id}`,
  });
  await Promise.all(list.map(async (sub: any) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 2419200 });
      sent++;
    } catch (error: any) {
      const code = Number(error?.statusCode || error?.status || 0);
      if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      else console.warn("Push delivery failed:", code, String(error?.message || error));
    }
  }));
  return sent;
}

async function createAndSend(employeeId: string, localDate: string, code: string, title: string, body: string, kind: string, subscriptions: any[], settings: Record<string, string>) {
  const { data: inserted, error: logError } = await admin.from("scheduled_notification_log")
    .upsert({ employee_id: employeeId, local_date: localDate, notification_code: code },
      { onConflict: "employee_id,local_date,notification_code", ignoreDuplicates: true })
    .select("id");
  if (logError) throw logError;
  if (!inserted?.length) return 0;
  const { data: notice, error } = await admin.from("notifications")
    .insert({ employee_id: employeeId, title, body, kind }).select("id,title,body,kind,created_at").single();
  if (error) throw error;
  return await pushToEmployee(employeeId, notice, subscriptions, settings);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  try {
    const body = await req.json().catch(() => ({}));
    const { data: cronSecret, error: secretError } = await admin.rpc("khalifa_get_prayer_cron_secret");
    if (secretError) throw secretError;
    if (!cronSecret || body?.cron_secret !== cronSecret) {
      return Response.json({ error: "Unauthorized scheduler" }, { status: 401, headers: corsHeaders });
    }

    const local = cairoParts(new Date());
    const { data: employees, error: employeeError } = await admin.from("employees")
      .select("id").eq("active", true).eq("role", "employee");
    if (employeeError) throw employeeError;
    const { data: subscriptions, error: subError } = await admin.from("push_subscriptions").select("employee_id,endpoint,p256dh,auth");
    if (subError) throw subError;
    const { data: settings, error: configError } = await admin.rpc("khalifa_get_webpush_config");
    if (configError) throw configError;
    const vapid = (settings || {}) as Record<string, string>;

    let sent = 0;
    let prayerCode: string | null = null;
    const timings = await getPrayerTimings(local);
    const prayer = PRAYERS.find((item) => String(timings[item.key] || "").slice(0, 5) === local.clock);
    if (prayer) {
      prayerCode = prayer.code;
      for (const employee of employees || []) {
        sent += await createAndSend(employee.id, local.date, `prayer_${prayer.code}`,
          `حان وقت صلاة ${prayer.name} · شركة الخليفة`, prayer.body, "prayer", subscriptions || [], vapid);
      }
    }

    let attendanceReminders = 0;
    if (local.clock === "14:00" && local.weekday !== "Friday") {
      const { data: attendanceRows, error: attendanceError } = await admin.from("attendance")
        .select("employee_id,check_in").eq("work_date", local.date).not("check_in", "is", null);
      if (attendanceError) throw attendanceError;
      const checkedIn = new Set((attendanceRows || []).map((row: any) => row.employee_id));
      for (const employee of employees || []) {
        if (checkedIn.has(employee.id)) continue;
        const pushed = await createAndSend(employee.id, local.date, "attendance_reminder_1400",
          "تذكير الحضور · شركة الخليفة",
          "الساعة ٢:٠٠ — لو وصلت مقر الشركة، افتح البرنامج وسجّل حضورك دلوقتي عشان ما تنساش.",
          "attendance_reminder", subscriptions || [], vapid);
        attendanceReminders += 1;
        sent += pushed;
      }
    }

    return Response.json({
      success: true, local_time: local.clock, prayer: prayerCode, attendance_reminders: attendanceReminders,
      push_sent: sent, provider: "AlAdhan", calculation_method: 5, location: "Giza, Egypt",
    }, { headers: corsHeaders });
  } catch (error) {
    console.error("prayer-notifications failed", error);
    return Response.json({ error: String((error as Error)?.message || error) }, { status: 500, headers: corsHeaders });
  }
});
