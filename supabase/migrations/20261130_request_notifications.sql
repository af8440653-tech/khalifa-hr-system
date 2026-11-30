-- Notifications for new requests and management decisions.
-- Apply after schema.sql, 20261129_accounts.sql, and 20261130_employee_portal.sql.

create or replace function public.notify_management_of_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  request_kind text := tg_table_name;
  request_title text;
  request_body text;
  manager_row record;
begin
  if tg_table_name = 'loans' then
    request_title := 'طلب سلفة جديد';
    request_body := 'تم تقديم طلب سلفة بمبلغ ' || new.amount::text || ' جنيه. راجع الطلب من لوحة الموارد البشرية.';
  else
    request_title := 'طلب إذن جديد';
    request_body := 'تم تقديم طلب إذن بتاريخ ' || new.permission_date::text || ' من ' || new.from_time::text || ' إلى ' || new.to_time::text || '.';
  end if;

  for manager_row in
    select id from public.employees
    where active = true and role in ('admin', 'hussein')
  loop
    insert into public.notifications(employee_id, title, body, kind)
    values (manager_row.id, request_title, request_body,
      case when tg_table_name = 'loans' then 'loan' else 'permission' end);
  end loop;
  return new;
end;
$$;

drop trigger if exists notify_management_new_loan on public.loans;
create trigger notify_management_new_loan
after insert on public.loans
for each row execute function public.notify_management_of_request();

drop trigger if exists notify_management_new_permission on public.permissions;
create trigger notify_management_new_permission
after insert on public.permissions
for each row execute function public.notify_management_of_request();

create or replace function public.notify_employee_of_decision()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  decision_title text;
  decision_body text;
  notification_kind text;
begin
  if old.status is not distinct from new.status then
    return new;
  end if;

  if tg_table_name = 'loans' then
    notification_kind := 'loan';
    decision_title := 'تحديث طلب السلفة';
    decision_body := 'تم تحديث حالة طلب السلفة إلى: ' ||
      case new.status when 'approved' then 'تمت الموافقة' when 'rejected' then 'مرفوض' else 'قيد المراجعة' end || '.';
  else
    notification_kind := 'permission';
    decision_title := 'تحديث طلب الإذن';
    decision_body := 'تم تحديث حالة طلب الإذن إلى: ' ||
      case new.status when 'approved' then 'تمت الموافقة' when 'rejected' then 'مرفوض' else 'قيد المراجعة' end || '.';
  end if;

  insert into public.notifications(employee_id, title, body, kind)
  values (new.employee_id, decision_title, decision_body, notification_kind);
  return new;
end;
$$;

drop trigger if exists notify_employee_loan_decision on public.loans;
create trigger notify_employee_loan_decision
after update of status on public.loans
for each row execute function public.notify_employee_of_decision();

drop trigger if exists notify_employee_permission_decision on public.permissions;
create trigger notify_employee_permission_decision
after update of status on public.permissions
for each row execute function public.notify_employee_of_decision();
