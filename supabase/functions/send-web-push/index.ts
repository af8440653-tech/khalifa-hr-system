import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const url = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
async function config() {
  const { data, error } = await admin.rpc("khalifa_get_webpush_config");
  if (error) throw error;
  return (data || {}) as Record<string, string>;
}
async function signedInEmployee(req: Request) {
  const authorization = req.headers.get("Authorization");
  if (!authorization) return null;
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data.user) return null;
  const { data: employee, error: employeeError } = await admin
    .from("employees")
    .select("id,role,active")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (employeeError || !employee?.active) return null;
  return employee;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();

    if (body?.action === "initialize" || body?.action === "get_public_key") {
      const employee = await signedInEmployee(req);
      if (!employee) return reply({ error: "Authentication required" }, 401);
      if (body.action === "initialize" && !["admin", "hussein"].includes(employee.role)) {
        return reply({ error: "Only management can initialize Web Push" }, 403);
      }

      let settings = await config();
      if (body.action === "initialize" && !settings.public_key) {
        const keys = webpush.generateVAPIDKeys();
        const webhookSecret = crypto.randomUUID() + "-" + crypto.randomUUID();
        const { error } = await admin.rpc("khalifa_save_webpush_config", {
          p_public_key: keys.publicKey,
          p_private_key: keys.privateKey,
          p_webhook_secret: webhookSecret,
        });
        if (error) throw error;
        settings = await config();
      }
      if (!settings.public_key) return reply({ error: "Web Push has not been initialized" }, 503);
      return reply({ success: true, publicKey: settings.public_key });
    }

    const settings = await config();
    if (!settings.webhook_secret || body?.webhook_secret !== settings.webhook_secret) {
      return reply({ error: "Unauthorized webhook" }, 401);
    }
    const employeeId = String(body?.employee_id || "");
    const notification = body?.notification || {};
    if (!employeeId || !notification.id) return reply({ error: "Invalid notification payload" }, 400);
    if (!settings.public_key || !settings.private_key) return reply({ error: "Web Push keys are missing" }, 503);

    const { data: employee, error: employeeError } = await admin
      .from("employees")
      .select("role,active")
      .eq("id", employeeId)
      .maybeSingle();
    if (employeeError) throw employeeError;
    if (!employee?.active || !["employee", "admin", "hussein"].includes(employee.role)) {
      return reply({ error: "Recipient is not an active Khalifa account" }, 403);
    }

    const { data: subscriptions, error } = await admin
      .from("push_subscriptions")
      .select("endpoint,p256dh,auth")
      .eq("employee_id", employeeId);
    if (error) throw error;
    if (!subscriptions?.length) return reply({ success: true, sent: 0 });

    webpush.setVapidDetails(
      "https://af8440653-tech.github.io/khalifa-hr-system/",
      settings.public_key,
      settings.private_key,
    );

    const notificationAnchor = "#notification-" + encodeURIComponent(String(notification.id));
    const targetUrl = String(notification.target_url || (employee.role === "employee"
      ? "/khalifa-hr-system/employee.html" + notificationAnchor
      : "/khalifa-hr-system/" + notificationAnchor));
    const payload = JSON.stringify({
      title: notification.title || "إشعار من شركة الخليفة",
      body: notification.body || "لديك تحديث جديد من الإدارة",
      kind: notification.kind || "general",
      created_at: notification.created_at || new Date().toISOString(),
      url: targetUrl,
      tag: "khalifa-" + notification.id,
      avatar_url: notification.avatar_url || null,
      icon: notification.avatar_url || null,
    });

    let sent = 0;
    const failures: string[] = [];
    await Promise.all(subscriptions.map(async (subscription: any) => {
      try {
        await webpush.sendNotification({
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        }, payload, { TTL: 2419200 });
        sent++;
      } catch (error: any) {
        const statusCode = Number(error?.statusCode || error?.status || 0);
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
        } else {
          failures.push(String(error?.message || error));
        }
      }
    }));
    return reply({ success: true, sent, failures: failures.length });
  } catch (error) {
    console.error("send-web-push failed", error);
    return reply({ error: String((error as any)?.message || error) }, 500);
  }
});
