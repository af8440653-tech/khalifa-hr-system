create or replace function public.dispatch_khalifa_scheduled_notifications()
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  local_now timestamp := timezone('Africa/Cairo', now());
  local_day date := local_now::date;
  hh int := extract(hour from local_now)::int;
  mm int := extract(minute from local_now)::int;
  attendance_day date;
  n record;
  code text;
  title_text text;
  body_text text;
begin
  if mm not in (0,30) then return; end if;
  if extract(isodow from local_day) = 5
     or (hh = 0 and extract(isodow from (local_day - 1)) = 5) then
    return;
  end if;
  attendance_day := case when hh = 0 then local_day - 1 else local_day end;
  if hh = 12 and mm = 0 then
    code := 'work_reminder_1200';
    title_text := 'رزان: تذكير بموعد الشغل';
    body_text := 'صباح النشاط! ميعاد بداية الشغل الساعة ٢ ظهرًا. جهّز نفسك ليوم ناجح.';
  elsif hh = 13 and mm = 0 then
    code := 'work_reminder_1300';
    title_text := 'رزان: فاضل ساعة على الشغل';
    body_text := 'تذكير لطيف: فاضل ساعة على بداية الشغل الساعة ٢ ظهرًا. نتمنى لك يومًا موفقًا.';
  elsif hh = 14 and mm = 0 then
    code := 'work_reminder_1400';
    title_text := 'رزان: ميعاد بداية الشغل';
    body_text := 'بدأ ميعاد الشغل. جهّز نفسك وسجّل حضورك من مقر الشركة.';
  elsif hh = 14 and mm = 30 then
    code := 'work_reminder_1430';
    title_text := 'رزان: آخر تنبيه لتسجيل الحضور';
    body_text := 'ده آخر تنبيه بميعاد الحضور. من فضلك ادخل البرنامج وسجّل حضورك الآن من مقر الشركة.';
  elsif hh = 15 and mm = 0 then
    code := 'motivation_1500';
    title_text := 'رسالة تحفيزية من رزان';
    body_text := 'بداية قوية تصنع يومًا ناجحًا. ركّز على أولوياتك وابدأ بخطوة واضحة.';
  elsif hh = 18 and mm = 0 then
    code := 'motivation_1800';
    title_text := 'رزان: كمّل بنفس القوة';
    body_text := 'أحسنت فيما أنجزته حتى الآن. خُد دقيقة رتّب أولوياتك وكمّل بنفس التركيز.';
  elsif hh = 21 and mm = 0 then
    code := 'motivation_2100';
    title_text := 'رزان: إنجازك بيفرق';
    body_text := 'كل إنجاز صغير بيقرّبنا من نتيجة كبيرة. راجع اللي خلصته وأنهِ يومك بإتقان.';
  elsif hh = 0 and mm = 0 then
    code := 'motivation_0000';
    title_text := 'رزان: شكرًا لمجهودك النهارده';
    body_text := 'شكرًا على مجهودك النهارده. خُد راحتك واستعد ليوم جديد مليان إنجاز.';
  else
    return;
  end if;
  for n in
    select e.id from public.employees e
    where e.active = true and e.role = 'employee'
      and not exists (
        select 1 from public.attendance a
        where a.employee_id = e.id
          and a.work_date = attendance_day
          and a.check_out is not null
      )
  loop
    insert into public.scheduled_notification_log(employee_id,local_date,notification_code)
    values(n.id,local_day,code) on conflict do nothing;
    if found then
      insert into public.notifications(employee_id,title,body,kind)
      values(n.id,title_text,body_text,case when code like 'work_%' then 'attendance' else 'motivation' end);
    end if;
  end loop;
end;
$function$;
