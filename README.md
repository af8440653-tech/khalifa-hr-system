# نظام الخليفة لإدارة الشركة

واجهة عربية RTL للمدير والمشرف والموظف، مرتبطة بقاعدة Supabase السحابية.

## الملفات
- `index.html`, `styles.css`, `app.js`: واجهة الدخول ولوحات النظام.
- `supabase/schema.sql`: الجداول والسياسات الأساسية.
- `supabase/migrations/20261129_accounts.sql`: إضافة اسم المستخدم وتحديث سياسات المشرف.
- `supabase/functions/create-employee/index.ts`: إنشاء حسابات الموظفين من لوحة المدير بشكل آمن.

## إعداد السحابة (مرة واحدة)
1. افتح مشروع Supabase الموجود باسم Khalifa Company.
2. شغّل `supabase/schema.sql` في SQL Editor إذا لم تكن قد شغلته سابقاً.
3. شغّل `supabase/migrations/20261129_accounts.sql`.
4. انشر Edge Function باسم `create-employee` من مجلد `supabase/functions/create-employee` باستخدام Supabase CLI: `supabase login` ثم `supabase link --project-ref PROJECT_REF` ثم `supabase functions deploy create-employee`.
5. من Project Settings > API خذ Project URL وanon/publishable key.
6. أنشئ ملف `supabase-config.js` في مجلد الموقع وضع فيه:
   `window.KHALIFA_SUPABASE_URL = "https://PROJECT.supabase.co";`
   `window.KHALIFA_SUPABASE_ANON_KEY = "PUBLIC_ANON_KEY";`
7. أنشئ أول مستخدم مدير من Supabase Authentication، ثم أضف صفه في employees واربط `user_id` بمعرف المستخدم واجعل role = `admin` وusername = اسم دخوله.
8. انشر ملفات الواجهة على Cloudflare Pages (الخطة المجانية) واربطه بمستودع GitHub. مجلد الإخراج هو جذر المشروع ولا تحتاج build command.

## إضافة الموظفين
بعد دخول المدير أو حسين، افتح الموظفون والحسابات > إضافة موظف. حسين يستطيع إنشاء حسابات موظفين فقط؛ صلاحيات المدير لا يمنحها إلا المدير الرئيسي. اكتب بياناته واسم المستخدم وكلمة المرور المؤقتة. ستنشئ Edge Function حساب Auth وسجل الموظف معاً. أرسل بيانات الدخول للموظف على انفراد.

## الصلاحيات
- admin: مدير النظام، إنشاء الحسابات وإدارة بيانات الموظفين.
- hussein: مشرف يطّلع على فريق العمل ويراجع السلف والأذونات.
- employee: يشاهد بياناته ويسجل حضوره ويطلب سلفة أو إذناً.

## حماية البيانات
مفتاح Service Role لا يوضع في ملفات الموقع أو GitHub مطلقاً. يجب أن يبقى داخل بيئة Supabase فقط. اختبر حساب مدير وحسين وموظف تجريبي قبل إدخال بيانات حقيقية.

## ملاحظات
الاستضافة وقاعدة البيانات على الخطط المجانية لها حدود استخدام وقد تتوقف المشاريع المجانية الخاملة مؤقتاً حسب سياسة المزود. التقرير الحالي قابل للطباعة؛ الإرسال الآلي الخميس 11 مساءً يحتاج جدولة Cron/Edge Function لاحقاً.


## النسخة المكتبية التجريبية v0.1
- مسار الواجهة: `demo/index.html`.
- تصميم عربي RTL متجاوب مع لوحة رئيسية وقائمة جانبية وإدارة موظفين وحضور وانصراف وطلبات سلف وأذونات وتقارير قابلة للطباعة.
- حسابات العرض التجريبية: `admin` أو `hussein` أو `ahmed`، وكلمة المرور لكل حساب `khalifa123`.
- هذه نسخة واجهة أولية محلية؛ بياناتها تحفظ في متصفح الجهاز عبر LocalStorage ولا تتصل بقاعدة Supabase ولا تصلح للاستخدام الفعلي أو إدخال بيانات موظفين حقيقية.
- لم يتم نشر GitHub Pages بعد، ولم يتم اختبارها على أجهزة متعددة. ربط Supabase وتأمين الصلاحيات وإنشاء الحسابات الحقيقية خطوات لاحقة منفصلة.
