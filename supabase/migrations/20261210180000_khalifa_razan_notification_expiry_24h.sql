create or replace function public.cleanup_khalifa_razan_notifications()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  removed_count integer := 0;
begin
  delete from public.notifications
  where created_at < now() - interval '24 hours'
    and (
      title like 'رزان:%'
      or title = 'رسالة تحفيزية من رزان'
    );
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

revoke all on function public.cleanup_khalifa_razan_notifications() from public, anon, authenticated;

select cron.schedule(
  'khalifa-expire-razan-notifications',
  '*/30 * * * *',
  'select public.cleanup_khalifa_razan_notifications();'
);
