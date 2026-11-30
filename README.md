# نظام الخليفة لإدارة الشركة

تطبيق موارد بشرية عربي RTL لشركة الخليفة للدعاية والإعلان. الواجهة تُستضاف على GitHub Pages، بينما بيانات الموظفين والحضور والطلبات تبقى في Supabase ولا تُحفظ في GitHub.

## مكونات المشروع
- `index.html`, `styles.css`, `app.js`: واجهة النظام.
- `supabase/schema.sql`: الجداول الأساسية وسياسات الوصول.
- `supabase/migrations/20261129_accounts.sql`: حسابات المستخدمين وتقوية صلاحيات الصفوف والأعمدة.
- `supabase/migrations/20261130_employee_portal.sql`: إشعارات الموظفين وساعات العمل وسجل الأوامر.
- `supabase/migrations/20261130_request_notifications.sql`: إشعارات تلقائية للإدارة عند وصول طلب، وللموظف عند اعتماد الطلب أو رفضه.
- `supabase/functions/create-employee/index.ts`: إنشاء حسابات الموظفين من لوحة الإدارة.

## إعداد Supabase
1. شغّل `supabase/schema.sql` في SQL Editor.
2. شغّل `supabase/migrations/20261129_accounts.sql` بعده.
3. شغّل `supabase/migrations/20261130_employee_portal.sql`.
4. شغّل `supabase/migrations/20261130_request_notifications.sql`.
5. انشر Edge Function باسم `create-employee` باستخدام Supabase CLI.
6. اضبط أسرار Edge Function في Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`. مفتاح Service Role يبقى داخل Supabase فقط ولا يُرسل للمتصفح أو GitHub.
7. أنشئ أول مستخدم مدير من Authentication > Users > Add user ببريد ينتهي بـ `@khalifa-hr.com` وكلمة مرور مؤقتة، ثم انسخ UUID الخاص به. في SQL Editor نفّذ: `insert into public.employees(user_id,name,username,role,active) values ('UUID','مدير النظام','admin','admin',true);` بعد استبدال UUID بالمعرّف الحقيقي. بعدها سجّل الدخول باسم المستخدم `admin` وكلمة المرور التي أنشأتها.

## إعداد النشر على GitHub Pages
1. اجعل المستودع Public لاستخدام GitHub Pages مجاناً.
2. من Settings > Secrets and variables > Actions أضف:
   - `SUPABASE_URL`: رابط مشروع Supabase.
   - `SUPABASE_ANON_KEY`: مفتاح anon/publishable العام فقط.
3. من Settings > Pages اختر GitHub Actions كمصدر للنشر.
4. شغّل workflow المسمى Deploy Khalifa HR to GitHub Pages أو ادفع تحديثاً للفرع main.

يُنشأ ملف `supabase-config.js` داخل ناتج النشر فقط من أسرار GitHub Actions. لا ترفع هذا الملف إلى المستودع.

## الصلاحيات المقصودة
- `admin`: مدير النظام وإدارة الموظفين.
- `hussein`: مشرف الموارد البشرية؛ يرى الفريق ويراجع السلف والأذونات، ولا يمنح نفسه صلاحيات مدير.
- `employee`: يرى سجله وطلباته فقط، ويسجل حضوره ويقدم طلباته.

## الخصوصية والأمان
- جعل مستودع الكود عاماً لا يجعل قاعدة Supabase عامة؛ حماية البيانات تعتمد على Authentication وRow Level Security (RLS) وسياسات الأعمدة.
- الموظف لا يحصل إلا على صفوفه. الإدارة ترى سجلات الفريق وفق الدور.
- كلمات المرور لا تُعرض في ملفات الموظفين ولا تُخزن كنص في قاعدة بيانات التطبيق؛ Supabase Auth يديرها.
- لا تضع Service Role Key أو كلمات مرور الموظفين أو بياناتهم الفعلية في GitHub.
- اختبر بحساب مدير وحسين وموظف تجريبي قبل استخدام بيانات الشركة الحقيقية.

## ملاحظات تشغيلية
- إعداد تقارير السبت إلى الخميس موجود في الواجهة، لكن إرسال التقرير تلقائياً الخميس 11 مساءً يحتاج إعداد جدولة مستقلة ولم يُفعّل بعد.
- أي تغيير في صلاحيات SQL يجب اختباره بحسابات مختلفة قبل الاعتماد الفعلي.


## معاينة واجهة حسين
- ملف المعاينة: `demo/hussein.html`.
- بعد تفعيل GitHub Pages ونجاح النشر، رابط المعاينة المتوقع: `https://af8440653-tech.github.io/khalifa-hr-system/demo/hussein.html`.
- المعاينة تحتوي بيانات توضيحية وتفاعلات محلية فقط؛ الموافقات لا تُحفظ في Supabase ولا تؤثر على سجلات الشركة.
- أصبح نشر الواجهة الثابتة لا يتطلب مفاتيح Supabase. عند إضافة `SUPABASE_URL` و`SUPABASE_ANON_KEY` إلى GitHub Actions Secrets، يمكن نشر الواجهة الأساسية بإعداد الاتصال السحابي. لا تضع مفتاح Service Role في GitHub.
- تفعيل Pages نفسه ونجاح أول عملية نشر ما زالا يحتاجان التحقق من إعدادات المستودع ونتيجة GitHub Actions.

## بوابة الموظفين واستضافة Cloudflare Pages
- صفحة الموظف الفعلية: `employee.html` (تسجيل دخول Supabase وعرض سجله الشخصي).
- ترحيل إضافات البوابة: `supabase/migrations/20261130_employee_portal.sql`؛ يشغّل بعد المخطط الأساسي وترحيل الحسابات.
- إعداد Cloudflare Pages: Build command = `bash build.sh`، وBuild output directory = `dist`، وRoot directory = `/`.
- أضف متغيري البيئة في إعدادات Cloudflare Pages لكل من Production وPreview: `SUPABASE_URL` و`SUPABASE_ANON_KEY` (المفتاح العام publishable/anon فقط).
- لا تضف `SUPABASE_SERVICE_ROLE_KEY` إلى Cloudflare أو المتصفح؛ يبقى سرًا داخل Supabase Edge Functions فقط.
- رابط بوابة الموظفين بعد نجاح النشر سيكون `https://<اسم-المشروع>.pages.dev/employee.html`.
- قبل الاستخدام الفعلي يجب تطبيق ملفات SQL ونشر Edge Function `create-employee` وضبط أسرارها واختبار عزل حسابين موظفين.
