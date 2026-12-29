-- Include the employee's name and request details in manager notifications.
-- The existing notification insert trigger continues to dispatch these rows through Web Push.
create or replace function public.notify_management_of_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  request_title text;
  request_body text;
  employee_name text;
  manager_row record;
begin
  select e.name into employee_name
  from public.employees e
  where e.id = new.employee_id;

  employee_name := coalesce(nullif(employee_name, ''), 'موظف');

  if tg_table_name = 'loans' then
    request_title := 'طلب جديد من ' || employee_name;
    request_body := employee_name || ' أرسل طلب سلفة بمبلغ ' || new.amount::text || ' جنيه. راجع الطلب من لوحة حسين.';
  else
    request_title := 'طلب إجازة من ' || employee_name;
    request_body := employee_name || ' أرسل طلب إجازة: ' ||
      coalesce(new.from_day::text, new.permission_date::text, '') ||
      case when new.to_day is not null then ' إلى ' || new.to_day::text else '' end ||
      case when new.reason is not null and new.reason <> '' then ' · السبب: ' || new.reason else '' end;
  end if;

  for manager_row in
    select id from public.employees
    where active = true and role in ('admin', 'hussein')
  loop
    insert into public.notifications(employee_id, title, body, kind, request_id)
    values (
      manager_row.id,
      request_title,
      request_body,
      case when tg_table_name = 'loans' then 'loan' else 'permission' end,
      new.id
    );
  end loop;
  return new;
end;
$$;
