-- Route background Web Push to managers for incoming requests as well as employees.
-- The Edge Function validates the webhook secret for database-originated requests
-- and validates the signed-in user itself for browser actions.
create or replace function private.dispatch_employee_web_push()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_secret text;
  v_url text := 'https://bhziigtzxgusicauqqkn.supabase.co/functions/v1/send-web-push';
begin
  if not exists (
    select 1 from public.employees e
    where e.id = new.employee_id and e.active = true
      and (e.role = 'employee' or (e.role in ('admin','hussein') and new.kind in ('loan_request','loans','loan','permissions')))
  ) then return new; end if;
  if not exists (select 1 from public.push_subscriptions s where s.employee_id = new.employee_id) then return new; end if;
  select d.decrypted_secret into v_secret from vault.decrypted_secrets d where d.name = 'khalifa_webpush_webhook_secret' limit 1;
  if v_secret is null then raise warning 'Khalifa Web Push is not initialized yet.'; return new; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('webhook_secret',v_secret,'employee_id',new.employee_id,'notification',jsonb_build_object('id',new.id,'title',new.title,'body',new.body,'kind',new.kind)),
    headers := jsonb_build_object('Content-Type','application/json'),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  raise warning 'Khalifa Web Push dispatch failed: %', sqlerrm;
  return new;
end;
$function$;
