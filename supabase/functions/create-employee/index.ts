import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) return reply({ error: "Server configuration missing" }, 500);

    const auth = req.headers.get("Authorization");
    if (!auth) return reply({ error: "Unauthorized" }, 401);

    const caller = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: userErr } = await caller.auth.getUser();
    if (userErr || !user) return reply({ error: "Unauthorized" }, 401);

    const { data: actor, error: actorErr } = await caller
      .from("employees").select("role").eq("user_id", user.id).eq("active", true).single();
    if (actorErr || !["admin", "hussein"].includes(actor?.role)) {
      return reply({ error: "Only management can create accounts" }, 403);
    }

    const body = await req.json();
    const name = String(body.name || "").trim();
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!name || !/^[a-z0-9._-]{3,24}$/.test(username) || password.length < 8) {
      return reply({ error: "راجع الاسم واسم المستخدم وكلمة المرور (8 أحرف على الأقل)." }, 400);
    }
    if (!["employee", "hussein", "admin"].includes(body.role)) {
      return reply({ error: "Invalid role" }, 400);
    }
    if (actor.role === "hussein" && body.role !== "employee") {
      return reply({ error: "Supervisor can create employee accounts only" }, 403);
    }

    const admin = createClient(url, service);
    const { data: existing, error: lookupErr } = await admin
      .from("employees").select("id").ilike("username", username).maybeSingle();
    if (lookupErr) return reply({ error: lookupErr.message }, 500);
    if (existing) return reply({ error: "اسم المستخدم مستخدم بالفعل" }, 409);

    const email = username + "@khalifa-hr.com";
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { name, username },
    });
    if (createErr) return reply({ error: createErr.message }, 400);

    const { data: employee, error: insertErr } = await admin.from("employees").insert({
      user_id: created.user.id, name, username,
      phone: body.phone || null, job_title: body.job_title || null,
      salary: Number(body.salary || 0), hire_date: body.hire_date || null,
      role: body.role, active: true,
    }).select("id,name,username,role").single();

    if (insertErr) {
      await admin.auth.admin.deleteUser(created.user.id);
      return reply({ error: insertErr.message }, 400);
    }
    return reply({ success: true, username: employee.username, employee });
  } catch (e) {
    return reply({ error: e instanceof Error ? e.message : "Unexpected error" }, 500);
  }
});
