-- Replace legacy work reminders with server-scheduled prayer-time Push notifications.
-- Uses the existing Web Push subscription table and the existing notification trigger.

create table if not exists public.khalifa_prayer_times_cache (
  prayer_date date primary key,
  timings jsonb not null,
  method_id integer not null default 5 check (method_id = 5),
  city text not null default 'Giza',
  fetched_at timestamptz not null default now()
);

create table if not exists public.khalifa_prayer_push_log (
  prayer_date date not null,
  prayer_key text not null check (prayer_key in ('fajr','dhuhr','asr','maghrib','isha')),
  created_at timestamptz not null default now(),
  primary key (prayer_date, prayer_key)
);

alter table public.khalifa_prayer_times_cache enable row level security;
alter table public.khalifa_prayer_push_log enable row level security;
revoke all on public.khalifa_prayer_times_cache from anon, authenticated;
revoke all on public.khalifa_prayer_push_log from anon, authenticated;
grant select, insert, update on public.khalifa_prayer_times_cache to service_role;
grant select, insert on public.khalifa_prayer_push_log to service_role;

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
  v_claimed integer := 0;
  v_sent integer := 0;
begin
  if p_prayer_date is null
     or p_prayer_date <> (now() at time zone 'Africa/Cairo')::date then
    raise exception 'Prayer notification date must be the current Cairo date';
  end if;

  if p_prayer_key not in ('fajr','dhuhr','asr','maghrib','isha') then
    raise exception 'Unsupported prayer key';
  end if;

  if length(coalesce(p_title,'')) < 1 or length(p_title) > 160
     or length(coalesce(p_body,'')) < 1 or length(p_body) > 500 then
    raise exception 'Invalid prayer notification text';
  end if;

  insert into public.khalifa_prayer_push_log(prayer_date, prayer_key)
  values (p_prayer_date, p_prayer_key)
  on conflict (prayer_date, prayer_key) do nothing;

  get diagnostics v_claimed = row_count;
  if v_claimed = 0 then
    return 0;
  end if;

  insert into public.notifications(employee_id, title, body, kind)
  select e.id, p_title, p_body, 'prayer'
  from public.employees e
  where e.active = true
    and e.role = 'employee';

  get diagnostics v_sent = row_count;
  return v_sent;
end;
$function$;

revoke all on function public.khalifa_dispatch_prayer_notification(date,text,text,text)
  from public, anon, authenticated;
grant execute on function public.khalifa_dispatch_prayer_notification(date,text,text,text)
  to service_role;

-- Turn off the old fixed-time work and motivation notification logic.
create or replace function public.dispatch_khalifa_scheduled_notifications()
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  return;
end;
$function$;

-- Remove only the known legacy Razan work/motivation notices; preserve all
-- attendance, leave, loan, manager, and other employee notifications.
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

-- Reuse the existing cron job but call the secure prayer dispatcher once per minute.
select cron.alter_job(
  job_id := (select jobid from cron.job where jobname = 'khalifa-scheduled-notifications'),
  schedule := '* * * * *',
  command := $cron$
    select net.http_post(
      url := 'https://bhziigtzxgusicauqqkn.supabase.co/functions/v1/dispatch-prayer-notifications',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-khalifa-cron-secret',
        (select d.decrypted_secret
         from vault.decrypted_secrets d
         where d.name = 'khalifa_webpush_webhook_secret'
         limit 1)
      ),
      body := jsonb_build_object('source', 'pg_cron'),
      timeout_milliseconds := 10000
    );
  $cron$
);

-- Keep prayer reminders for one day, then clear them from the employee inbox.
create or replace function public.cleanup_khalifa_razan_notifications()
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  removed_count integer := 0;
begin
  delete from public.notifications
  where created_at < now() - interval '24 hours'
    and (
      title like 'رزان:%'
      or title = 'رسالة تحفيزية من رزان'
      or title like 'حان الآن موعد صلاة %'
    );
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$function$;
