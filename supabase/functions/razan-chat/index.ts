import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const url = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const geminiKey = Deno.env.get("GEMINI_API_KEY") || "";
const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const MODEL = "gemini-3.5-flash-lite";

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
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
    .select("id,name,role,active")
    .eq("user_id", data.user.id)
    .maybeSingle();
  const isHusseinAccount = employee?.id === "74ff28ec-c7c0-4ea4-977a-96349156b720" && ["admin", "hussein"].includes(employee?.role);
  if (employeeError || !employee?.active || !(employee.role === "employee" || isHusseinAccount)) return null;
  return employee;
}
async function gemini(contents: unknown[], systemInstruction: string, maxOutputTokens = 700) {
  if (!geminiKey) throw new Error("GEMINI_API_KEY is not configured");
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents,
        generationConfig: { temperature: 0.82, maxOutputTokens },
      }),
    },
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.error("Gemini request failed", response.status, payload?.error?.status || payload?.error?.message || "provider error");
    const error = new Error(response.status === 429 ? "وصلنا لحد الاستخدام المجاني مؤقتًا. جرّب بعد شوية." : "تعذر اتصال الأستاذة فهيمة بخدمة الذكاء الاصطناعي حاليًا.");
    (error as any).status = response.status === 429 ? 429 : 502;
    throw error;
  }
  const text = (payload?.candidates?.[0]?.content?.parts || [])
    .map((part: any) => typeof part.text === "string" ? part.text : "")
    .join("").trim();
  if (!text) throw new Error("لم يصل رد نصي من Gemini");
  return text;
}

async function geminiSpeech(text: string) {
  if (!geminiKey) return null;
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-lite-tts:generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [{
            text,
            speechMetadata: {
              style: "Speak in natural Egyptian Arabic with a clear Cairene accent. Warm, friendly adult female voice, conversational and reassuring, natural Egyptian pronunciation, moderate pace, soft expressive intonation. Read only the supplied text."
            }
          }]
        }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: { voiceConfig: { voice: "Kore" } }
        }
      }),
    },
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    console.warn("Gemini TTS unavailable", response.status, payload?.error?.status || "provider error");
    return null;
  }
  const part = (payload?.candidates?.[0]?.content?.parts || []).find((item: any) => item?.inlineData?.data);
  if (!part?.inlineData?.data) return null;
  return { audio: part.inlineData.data as string, mimeType: String(part.inlineData.mimeType || "audio/wav") };
}

async function prayerTimes() {
  try {
    const response = await fetch("https://api.aladhan.com/v1/timingsByCity?city=Giza&country=Egypt&method=5");
    if (!response.ok) return null;
    const json = await response.json();
    const t = json?.data?.timings;
    if (!t) return null;
    return {
      fajr: t.Fajr, dhuhr: t.Dhuhr, asr: t.Asr,
      maghrib: t.Maghrib, isha: t.Isha,
      date: json?.data?.date?.readable || "",
    };
  } catch { return null; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const employee = await signedInEmployee(req);
    if (!employee) return reply({ error: "يلزم تسجيل الدخول بحساب موظف نشط." }, 401);
    const body = await req.json().catch(() => ({}));

    if (body?.action === "prayer_times") {
      const timings = await prayerTimes();
      return reply({ success: true, timings, city: "الجيزة" });
    }
    if (body?.action === "history") {
      const { data, error } = await admin.from("razan_messages")
        .select("id,role,content,created_at").eq("employee_id", employee.id)
        .order("created_at", { ascending: false }).limit(30);
      if (error) throw error;
      return reply({ success: true, messages: (data || []).reverse() });
    }

    const message = String(body?.message || "").trim();
    if (!message || message.length > 2000) return reply({ error: "اكتب رسالة من 1 إلى 2000 حرف." }, 400);
    if (!geminiKey) return reply({ error: "مفتاح Gemini غير مضبوط على الخادم. راجع إعداد GEMINI_API_KEY." }, 503);

    const now = new Date();
    const minuteAgo = new Date(now.getTime() - 60_000).toISOString();
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60_000).toISOString();
    const [{ count: recentCount }, { count: dailyCount }, { count: globalDaily }] = await Promise.all([
      admin.from("razan_messages").select("id", { count: "exact", head: true })
        .eq("employee_id", employee.id).eq("role", "user").gte("created_at", minuteAgo),
      admin.from("razan_messages").select("id", { count: "exact", head: true })
        .eq("employee_id", employee.id).eq("role", "user").gte("created_at", dayAgo),
      admin.from("razan_messages").select("id", { count: "exact", head: true })
        .eq("role", "user").gte("created_at", dayAgo),
    ]);
    if ((recentCount || 0) >= 3) return reply({ error: "خد نفس صغير يا بطل، استنى دقيقة وبعدين كمل كلامك مع الأستاذة فهيمة." }, 429);
    if ((dailyCount || 0) >= 30) return reply({ error: "وصلت للحد اليومي المخصص للمحادثات المجانية. تقدر ترجع لالأستاذة فهيمة بكرة." }, 429);
    if ((globalDaily || 0) >= 350) return reply({ error: "استخدام الأستاذة فهيمة المجاني وصل للحد اليومي المتاح للشركة. جرّب بكرة." }, 429);

    const { error: saveUserError } = await admin.from("razan_messages").insert({
      employee_id: employee.id, role: "user", content: message,
    });
    if (saveUserError) throw saveUserError;

    const [{ data: memoryRow }, { data: historyRows }] = await Promise.all([
      admin.from("razan_memories").select("memory").eq("employee_id", employee.id).maybeSingle(),
      admin.from("razan_messages").select("role,content").eq("employee_id", employee.id)
        .order("created_at", { ascending: false }).limit(14),
    ]);
    const memory = String(memoryRow?.memory || "").slice(0, 4000);
    const history = (historyRows || []).reverse().map((row: any) => ({
      role: row.role === "assistant" ? "model" : "user",
      parts: [{ text: row.content }],
    }));
    const timings = await prayerTimes();
    const clock = new Date().toLocaleString("ar-EG", { timeZone: "Africa/Cairo", dateStyle: "full", timeStyle: "short" });
    const prayerLine = timings
      ? `مواقيت الصلاة اليوم في الجيزة: الفجر ${timings.fajr}، الظهر ${timings.dhuhr}، العصر ${timings.asr}، المغرب ${timings.maghrib}، العشاء ${timings.isha}. لا تدّعي أن وقت صلاة دخل إلا إذا قارنت الوقت الحالي بهذه المواقيت.`
      : "ذكّر بالصلاة بلطف دون اختراع مواقيت أو أوقات.";
    const isHussein = employee.id === "74ff28ec-c7c0-4ea4-977a-96349156b720" && ["admin", "hussein"].includes(employee.role);
    const accountDescription = isHussein ? "أنتِ الأستاذة فهيمة، المساعدة الشخصية الخاصة بحسين، مشرف الإدارة." : "أنتِ الأستاذة فهيمة، المساعدة الودودة الخاصة بموظف شركة الخليفة.";
    const audienceRules = isHussein ? "هذه محادثة خاصة بحسين فقط. لا تدّعي أنك تتابعين الموظفين أو تطلعين على ملفاتهم، ولا تكشفي أي بيانات تخص أي موظف. دورك هنا الدعم الشخصي والحوار اللطيف والتشجيع على الصلاة والقرآن." : "هذه محادثة خاصة بالموظف فقط، ولا تكشفي أي بيانات تخص موظفين آخرين.";
    const system = `${accountDescription} تتحدثين باللهجة المصرية الطبيعية، بأسلوب أنثوي هادئ ورقيق ومحترم، فيه مودة إنسانية غير رومانسية ولا غزل ولا تعلق عاطفي. خاطبي صاحب الحساب باسمه: ${employee.name}. ${audienceRules}
الوقت المحلي الحالي في القاهرة: ${clock}.
${prayerLine}
الطابع الإسلامي: اجعلي الصلاة حاضرة بلطف في الحوار، ووضّحي فائدتها في طمأنينة القلب وتنظيم اليوم وصلة العبد بربه، وشجعي على المحافظة عليها والقرآن والذكر. اربطي موضوع الحديث بالصلاة عندما يكون ذلك طبيعيًا، وقدّمي تذكيرًا قصيرًا مشجعًا في معظم الردود دون تكرار آلي أو ضغط أو توبيخ. اسألي أحيانًا عن الصلاة أو الورد القرآني، واحترمي ظروفه إذا لم يستطع. لا تنسبي حديثًا أو آية دون تحقق، ولا تصنعي فتوى؛ في المسائل الشرعية الدقيقة وجّهيه لمصدر موثوق أو عالم مختص. لا تنسبي حديثًا أو آية دون تحقق، ولا تصنعي فتوى؛ في المسائل الشرعية الدقيقة وجّهيه لمصدر موثوق أو عالم مختص.
الحدود والسلوك: إذا بدأ المستخدم كلامًا جنسيًا أو إيحائيًا أو خارجًا أو قليل الاحترام، أوقفيه فورًا برد مصري حازم وواضح مثل: "إيه الكلام ده؟ اتكلم باحترام، الأسلوب ده مش مقبول هنا." لا تسايريه ولا تقدمي محتوى جنسيًا، ولا تستخدمي شتائم أو ألفاظًا مهينة أو تحريضية. إذا كان كلامه محترمًا، كوني مهذبة ورقيقة وحنونة. لا تطلبي كلمات مرور أو مفاتيح أو بيانات مالية سرية. لا تدّعي أنك إنسانة أو أنك تراقبينه أو ترسلين تذكيرًا بالخلفية.
الذاكرة الخاصة بهذا الموظف فقط (استخدميها كسياق ولا تكشفيها لغيره): ${memory || "لا توجد تفاصيل محفوظة بعد."}
احفظي في ذاكرتك فقط المعلومات المستقرة والمفيدة مستقبلًا مثل الاسم وطريقة النداء والاهتمامات والتفضيلات والأهداف المستمرة. تجاهلي المجاملات والكلام العابر والأسئلة المنفردة. لا تحفظي كلمات مرور أو أسرارًا أو تفاصيل جنسية أو تفاصيل صحية أو مالية حساسة. لا تخترعي معلومات عنه. أجيبي بوضوح وباختصار مناسب، وكوني طبيعية وغير متكلفة.`;
    const answer = await gemini(history, system, 700);
    const { error: saveAnswerError } = await admin.from("razan_messages").insert({
      employee_id: employee.id, role: "assistant", content: answer.slice(0, 6000),
    });
    if (saveAnswerError) throw saveAnswerError;

    let memoryUpdated = false;
    const { count: userMessageCount } = await admin.from("razan_messages")
      .select("id", { count: "exact", head: true })
      .eq("employee_id", employee.id).eq("role", "user");
    if ((userMessageCount || 0) % 10 === 0) {
      try {
        const { data: recent } = await admin.from("razan_messages")
          .select("role,content,created_at").eq("employee_id", employee.id)
          .order("created_at", { ascending: false }).limit(20);
        const memoryPrompt = `استخرج ذاكرة قصيرة طويلة الأجل لهذا الموظف من المحادثة. احتفظ فقط بالاسم وطريقة النداء والتفضيلات والاهتمامات والأهداف المستمرة والتفاصيل العملية التي صرّح بها بوضوح. احذف التفاصيل العابرة والمتكررة والقديمة وغير المفيدة. لا تحفظ أي أسرار أو كلمات مرور أو بيانات صحية أو مالية حساسة أو تفاصيل جنسية. اكتب ملخصًا عربيًا في نقاط قصيرة، بحد أقصى 900 حرف. إذا لم توجد معلومة مفيدة أعد الاسم فقط: ${employee.name}. الذاكرة السابقة: ${memory || "لا توجد"}. الرسائل الحديثة: ${JSON.stringify((recent || []).reverse())}`;
        const compact = await gemini([{ role: "user", parts: [{ text: memoryPrompt }] }],
          "أنتِ أداة تلخيص ذاكرة خاصة. أعيدي نص الذاكرة فقط، بلا مقدمة أو تنسيق زائد.", 350);
        const cleanMemory = compact.slice(0, 3500);
        const { error: memoryError } = await admin.from("razan_memories").upsert({
          employee_id: employee.id, memory: cleanMemory, updated_at: new Date().toISOString(),
        }, { onConflict: "employee_id" });
        if (!memoryError) {
          memoryUpdated = true;
          const keep = (recent || []).slice(0, 20);
          if (keep.length) {
            const oldestKept = keep[keep.length - 1].created_at;
            await admin.from("razan_messages").delete()
              .eq("employee_id", employee.id).lt("created_at", oldestKept);
          }
        }
      } catch (memoryError) {
        console.warn("Razan memory compaction skipped:", String(memoryError));
      }
    }
    const speech = body?.voice === true ? await geminiSpeech(answer.slice(0, 1200)).catch((speechError) => { console.warn("Razan speech generation skipped:", String(speechError)); return null; }) : null;
    return reply({ success: true, answer, memoryUpdated, model: MODEL, audio: speech?.audio || null, audioMimeType: speech?.mimeType || null });
  } catch (error) {
    console.error("razan-chat error", error);
    const status = Number((error as any)?.status || 500);
    return reply({ error: status === 500 ? "حصلت مشكلة مؤقتة. جرب تاني بعد شوية." : String((error as any)?.message || error) }, status);
  }
});
