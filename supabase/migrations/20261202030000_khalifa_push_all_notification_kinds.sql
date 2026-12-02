-- Ensure every notification inserted for an active employee or manager is dispatched to that account's registered devices.
create or replace function private.dispatch_employee_web_push()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_secret text;
begin
  if not exists (
    select 1
    from public.employees e
    where e.id = new.employee_id
      and e.active = true
      and e.role in ('employee', 'admin', 'hussein')
  ) then
    return new;
  end if;

  if not exists (
    select 1 from public.push_subscriptions s
    where s.employee_id = new.employee_id
  ) then
    return new;
  end if;

  select d.decrypted_secret
    into v_secret
  from vault.decrypted_secrets d
  where d.name = 'khalifa_webpush_webhook_secret'
  limit 1;

  if v_secret is null then
    raise warning 'Khalifa Web Push webhook secret is not configured.';
    return new;
  end if;

  perform net.http_post(
    url := 'https://bhziigtzxgusicauqqkn.supabase.co/functions/v1/send-web-push',
    body := jsonb_build_object(
      'webhook_secret', v_secret,
      'employee_id', new.employee_id,
      'notification', jsonb_build_object(
        'id', new.id,
        'title', new.title,
        'body', new.body,
        'kind', new.kind
      )
    ),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 5000
  );

  return new;
exception when others then
  raise warning 'Khalifa Web Push dispatch failed: %', sqlerrm;
  return new;
end;
$function$;
