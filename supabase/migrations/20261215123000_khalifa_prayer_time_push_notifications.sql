-- Improve the existing prayer-notifications path.
-- The current cron wrapper and secret remain in place; this migration only
-- increases the scheduler frequency and adds safe cached timings/idempotency.

create table if not exists public.khalifa_prayer_times_cache (
  prayer_date date primary key,
  timings jsonb not null,
  method_id integer not null default 5 check (method_id = 5),
  latitude double precision not null default 29.991,
  longitude double precision not null default 31.140,
  fetched_at timestamptz not null default now()
);

alter table public.khalifa_prayer_times_cache enable row level security;
revoke all on public.khalifa_prayer_times_cache from anon, authenticated;
grant select, insert, update on public.khalifa_prayer_times_cache to service_role;

create or replace function public.khalifa_dispatch_prayer_notification(
  p_prayer_date date,
  p_prayer_key text,
  p_title text,
  p_body text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sent integer := 0;
begin
  if p_prayer_date is null
     or p_prayer_date <> (now() at time zone 'Africa/Cairo')::date then
    raise exception 'Prayer notification date must be the current Cairo date';
  end if;

  if p_prayer_key is null
     or p_prayer_key not in ('fajr','dhuhr','asr','maghrib','isha') then
    raise exception 'Unsupported prayer key';
  end if;

  if length(coalesce(p_title,'')) < 1 or length(p_title) > 160
     or length(coalesce(p_body,'')) < 1 or length(p_body) > 500 then
    raise exception 'Invalid prayer notification text';
  end if;

  with newly_logged_employees as (
    insert into public.scheduled_notification_log(
      employee_id, local_date, notification_code
    )
    select e.id, p_prayer_date, 'prayer_' || p_prayer_key
    from public.employees e
    where e.active = true
      and e.role = 'employee'
    on conflict (employee_id, local_date, notification_code) do nothing
    returning employee_id
  )
  insert into public.notifications(employee_id, title, body, kind)
  select employee_id, p_title, p_body, 'prayer'
  from newly_logged_employees;

  get diagnostics v_sent = row_count;
  return v_sent;
end;
$function$;

revoke all on function public.khalifa_dispatch_prayer_notification(date,text,text,text)
  from public, anon, authenticated;
grant execute on function public.khalifa_dispatch_prayer_notification(date,text,text,text)
  to service_role;

-- Remove only the legacy work reminders and work-motivation messages from Razan.
-- Other notifications (leave, loans, attendance, management) remain untouched.
delete from public.notifications
where title in (
  'رزان: تذكير بموعد الشغل',
  'رزان: فاضل ساعة على الشغل',
  'رزان: ميعاد بداية الشغل',
  'رزان: آخر تنبيه لتسجيل الحضور',
  'رسالة تحفيزية من رزان',
  'رزان: كمّل بنفس القوة',
  'رزان: إنجازك بيفرق',
  'رزان: شكرًا لمجهودك النهارده'
);

delete from public.scheduled_notification_log
where notification_code like 'work_reminder_%'
   or notification_code like 'motivation_%';

-- The existing job "khalifa-prayer-notifications" already invokes the secure
-- prayer-notifications Edge Function every minute. Keep its command and secret intact.
select cron.alter_job(
  job_id := (
    select jobid
    from cron.job
    where jobname = 'khalifa-prayer-notifications'
  ),
  schedule := '* * * * *'
);
