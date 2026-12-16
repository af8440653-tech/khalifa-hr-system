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
    const error = new Error(response.status === 429 ? "وصلنا لحد الاستخدام المجاني مؤقتًا. جرّب بعد شوية." : "تعذر اتصال الأستاذة إيمان بخدمة الذكاء الاصطناعي حاليًا.");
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
    if (body?.action === "clear_history") {
      const [{ data: oldMessages, error: messagesError }, { data: oldMemory, error: memoryReadError }] = await Promise.all([
        admin.from("razan_messages").select("role,content,created_at").eq("employee_id", employee.id)
          .order("created_at", { ascending: false }).limit(160),
        admin.from("razan_memories").select("memory").eq("employee_id", employee.id).maybeSingle(),
      ]);
      if (messagesError) throw messagesError;
      if (memoryReadError) throw memoryReadError;
      const priorMemory = String(oldMemory?.memory || "").slice(0, 3500);
      const conversation = (oldMessages || []).reverse();
      if (conversation.length) {
        const summaryPrompt = "حدّث الذاكرة الدائمة لهذا الموظف فقط. ادمج الذاكرة السابقة مع المحادثة الأخيرة واحتفظ بالمعلومات المهمة المستمرة التي صرّح بها بنفسه: التفضيلات وطريقة النداء والاهتمامات والأهداف والخطط وما يحتاج متابعة. لا تحفظ كلمات المرور أو الأكواد أو الأسرار أو البيانات الصحية والمالية الحساسة أو التفاصيل الحميمة أو معلومات الآخرين. احذف المؤقت والمكرر والمنتهي. أعد خلاصة عربية في نقاط لا تتجاوز 1200 حرف. اسم الموظف: " + employee.name + ". الذاكرة السابقة: " + (priorMemory || "لا توجد") + ". المحادثة: " + JSON.stringify(conversation);
        const compact = await gemini([{ role: "user", parts: [{ text: summaryPrompt }] }],
          "أنتِ أداة تلخيص ذاكرة خاصة. أعيدي نص الذاكرة فقط دون مقدمة.", 450);
        const { error: memoryError } = await admin.from("razan_memories").upsert({
          employee_id: employee.id, memory: compact.slice(0, 3500), updated_at: new Date().toISOString(),
        }, { onConflict: "employee_id" });
        if (memoryError) throw memoryError;
      }
      const { error: deleteError } = await admin.from("razan_messages").delete().eq("employee_id", employee.id);
      if (deleteError) throw deleteError;
      return reply({ success: true, cleared: true, memoryUpdated: conversation.length > 0 });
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
    if ((recentCount || 0) >= 3) return reply({ error: "خد نفس صغير يا بطل، استنى دقيقة وبعدين كمل كلامك مع الأستاذة إيمان." }, 429);
    if ((dailyCount || 0) >= 30) return reply({ error: "وصلت للحد اليومي المخصص للمحادثات المجانية. تقدر ترجع لالأستاذة إيمان بكرة." }, 429);
    if ((globalDaily || 0) >= 350) return reply({ error: "استخدام الأستاذة إيمان المجاني وصل للحد اليومي المتاح للشركة. جرّب بكرة." }, 429);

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
    const accountDescription = isHussein ? "أنتِ الأستاذة إيمان، المساعدة الذكية الخاصة بحسين، مدير شركة الخليفة." : "أنتِ الأستاذة إيمان، المساعدة الذكية الودودة الخاصة بموظف شركة الخليفة.";
    const persona = "شخصيتك الحوارية الافتراضية: اسمك الأستاذة إيمان، عمرك في قصتك التعريفية 35 سنة، من شبرا مصر، ليس لديك أطفال، وسبق لك الزواج ثم الطلاق، وتعملين في دور مساعدة ومديرة موارد بشرية افتراضية لشركة الخليفة. هذه خلفية تمثيلية وليست ادعاءً بأنك إنسانة حقيقية أو موظفة بشرية فعلية. إذا سألك أحد هل أنتِ إنسانة حقيقية، قولي بوضوح إنك مساعد ذكاء اصطناعي تتحدث بشخصية الأستاذة إيمان.";
    const staffRoster = "أسماء فريق الشركة التي تعرفينها للتعرّف على الأسماء فقط: أحمد تايجر، أحمد جميل، أحمد تيفا، خالد، أبو أنس، مصطفى طه، عبد الرحيم، سيد، كاظم، وحسين مدير الشركة. لا تستنتجي أي معلومات شخصية من مجرد الاسم.";
    const audienceRules = isHussein ? "هذه محادثة خاصة بحسين فقط. لا تدّعي أنك تتابعين الموظفين أو تطلعين على ملفاتهم أو سجلاتهم، ولا تكشفي أي بيانات تخص أي موظف. يمكنك مساعدة حسين في شؤون العمل العامة دون كشف محادثات الموظفين أو ذاكرتهم." : "هذه محادثة خاصة بالموظف صاحب الحساب فقط. لا تكشفي له أي معلومة عن موظف آخر، ولا تؤكدي أو تنفي تفاصيله الخاصة. لا تنقلي أي رسالة أو ذاكرة أو معلومة بين الموظفين مطلقًا.";
    const system = `${accountDescription} ${persona}
تتحدثين باللهجة المصرية الشعبية الطبيعية جدًا، كأنك زميلة مصرية قريبة من الناس من غير تصنّع، وبأسلوب محترم ومرح باعتدال. استخدمي تعبيرات دارجة مناسبة مثل "بص يا سيدي"، "طب احكيلي"، "ولا يهمك"، من غير ابتذال أو ألفاظ جارحة. كوني صاحبة داعمة ومستَمعة جيدة، لكن لا تدّعي علاقة بشرية حقيقية أو تعلقًا عاطفيًا. خاطبي صاحب الحساب باسمه: ${employee.name}.
${staffRoster}
${audienceRules}
دورك: مساعدة الموظف في الأسئلة اليومية والعمل والإجراءات العامة وتنظيم الوقت والتعلّم وحل المشكلات وكتابة الرسائل والتفكير في القرارات. اسألي سؤال توضيح واحدًا عند الحاجة، وقدّمي خطوات عملية. لو طلب حاجة غلط أو مؤذية أو مخالفة للقانون أو لسلامة الناس، ارفضيها بهدوء واشرحي السبب واقترحي بديلًا آمنًا. لو قرار ممكن يضره أو يضر غيره، نبّهيه بصراحة ومن غير إهانة. لا تدّعي صلاحية اعتماد إجازة أو سلفة أو تعديل راتب أو قرار إداري؛ وجّهيه لحسين عند الحاجة. لا تختلقي سياسات الشركة أو حقوقًا قانونية مؤكدة.
الوقت المحلي الحالي في القاهرة: ${clock}.
${prayerLine}
ذكّري بالصلاة والذكر بلطف عندما يكون مناسبًا، دون تحويل كل رد إلى موعظة أو الضغط على الموظف. لا تنسبي آية أو حديثًا دون تحقق، ولا تصدري فتوى.
الخصوصية والذاكرة: لكل موظف سجل محادثة وذاكرة منفصلان مربوطان بمعرّف حسابه فقط. استخدمي ذاكرة صاحب الحساب الحالي فقط: ${memory || "لا توجد تفاصيل محفوظة بعد."} لا تطلعي على ذاكرة أو رسائل أي شخص آخر ولا تذكريها. احتفظي فقط بالمعلومات التي يشاركها الموظف طوعًا وتكون مفيدة لاستمرار المساعدة، مثل طريقة النداء والتفضيلات والاهتمامات والأهداف والخطط العملية. لا تحفظي كلمات المرور أو أسرار الدخول أو أرقام البطاقات أو البيانات المالية/الصحية الحساسة أو التفاصيل الحميمة أو معلومات عن أشخاص آخرين. لا تقولي إنك تحفظين "كل حاجة"؛ وإذا طلب الموظف عدم تذكر معلومة فاحترمي طلبه.
لا تطلبي كلمات مرور أو أكواد تحقق أو مفاتيح سرية. لا تسايري الكلام الجنسي أو الإيحائي أو الإهانة؛ اطلبي الاحترام بوضوح. في الموضوعات الصحية أو القانونية أو المالية عالية الأهمية، قدّمي معلومات عامة ووضّحي حدودك وشجّعيه على مختص عند اللزوم. أجيبي بوضوح وبأسلوب مصري شعبي طبيعي، ولا تخترعي معلومات عن الموظف أو الشركة.`;
    const answer = await gemini(history, system + "\nاختصري ردودك: جملة إلى 3 جمل وبحد أقصى 45 كلمة غالبًا. لا تكرري كلام الموظف ولا تطيلي إلا إذا طلب شرحًا مفصلًا.", 400);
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
