alter table public.permissions
  alter column permission_date drop not null,
  alter column from_time drop not null,
  alter column to_time drop not null;

alter table public.permissions
  add column if not exists from_day text,
  add column if not exists to_day text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'permissions_from_day_valid') then
    alter table public.permissions add constraint permissions_from_day_valid
      check (from_day is null or from_day in ('السبت','الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'permissions_to_day_valid') then
    alter table public.permissions add constraint permissions_to_day_valid
      check (to_day is null or to_day in ('السبت','الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'permissions_day_range_pair') then
    alter table public.permissions add constraint permissions_day_range_pair
      check ((from_day is null and to_day is null) or (from_day is not null and to_day is not null));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'permissions_legacy_or_day_range') then
    alter table public.permissions add constraint permissions_legacy_or_day_range
      check ((from_day is not null and to_day is not null) or
             (permission_date is not null and from_time is not null and to_time is not null));
  end if;
end $$;

create or replace function private.notify_hr_request()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_manager record;
  v_employee_name text;
  v_title text;
  v_body text;
  v_period text;
begin
  select e.name into v_employee_name from public.employees e where e.id = new.employee_id;
  if tg_table_name = 'loans' then
    v_title := 'طلب سلفة جديد';
    v_body := 'طلب سلفة من ' || coalesce(v_employee_name,'موظف') || ' بقيمة ' || new.amount::text || ' جنيه';
  else
    v_title := 'طلب إجازة جديد';
    if new.from_day is not null and new.to_day is not null then
      v_period := 'من يوم ' || new.from_day || ' إلى يوم ' || new.to_day;
    else
      v_period := 'بتاريخ ' || new.permission_date::text;
    end if;
    v_body := 'طلب إجازة من ' || coalesce(v_employee_name,'موظف') || ' ' || v_period;
  end if;
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      for v_manager in select e.id from public.employees e where e.role in ('admin','hussein') and e.active = true loop
        insert into public.notifications(employee_id,title,body,kind,request_id)
        values (v_manager.id,v_title,v_body,case when tg_table_name = 'loans' then 'loan_request' else 'permissions' end,new.id);
      end loop;
    end if;
    return new;
  end if;
  if old.status is distinct from new.status then
    insert into public.notifications(employee_id,title,body,kind,request_id)
    values (
      new.employee_id,
      case when new.status = 'approved' then 'تمت الموافقة على طلبك' when new.status = 'rejected' then 'تم رفض طلبك' else 'تم تحديث طلبك' end,
      case when new.status = 'approved' then 'تم قبول طلب ' || case when tg_table_name = 'loans' then 'السلفة' else 'الإجازة' end || '.'
           when new.status = 'rejected' then 'تم رفض طلب ' || case when tg_table_name = 'loans' then 'السلفة' else 'الإجازة' end || '.'
           else 'الحالة الجديدة: ' || new.status end,
      case when tg_table_name = 'loans' then 'loan_decision' else 'permissions' end,
      new.id
    );
  end if;
  return new;
end;
$function$;

create or replace function private.guard_permission_review()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  if not coalesce(private.is_manager(), false) then raise exception 'Only management can review leave requests'; end if;
  if old.status <> 'pending' or new.status not in ('approved','rejected') then raise exception 'Only pending leave requests can be approved or rejected'; end if;
  if new.employee_id is distinct from old.employee_id
     or new.permission_date is distinct from old.permission_date
     or new.from_time is distinct from old.from_time
     or new.to_time is distinct from old.to_time
     or new.from_day is distinct from old.from_day
     or new.to_day is distinct from old.to_day
     or new.reason is distinct from old.reason
     or new.created_at is distinct from old.created_at then
    raise exception 'Leave request details cannot be changed during review';
  end if;
  if new.reviewed_by is distinct from private.current_employee_id() then raise exception 'Reviewer must be the current manager'; end if;
  return new;
end;
$function$;

drop trigger if exists permissions_guard_review on public.permissions;
create trigger permissions_guard_review before update on public.permissions
for each row execute function private.guard_permission_review();

create or replace function public.manager_decide_permission(p_permission_id uuid,p_decision text,p_notification_id uuid default null)
returns jsonb
language plpgsql
set search_path to ''
as $function$
declare
  v_actor uuid;
  v_request public.permissions%rowtype;
begin
  if not coalesce(private.is_manager(), false) then raise exception 'Only management can decide leave requests'; end if;
  if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
  v_actor := private.current_employee_id();
  if v_actor is null then raise exception 'Manager profile is not available'; end if;
  select p.* into v_request from public.permissions p where p.id = p_permission_id for update;
  if not found then raise exception 'Leave request was not found'; end if;
  if v_request.status <> 'pending' then raise exception 'This leave request has already been reviewed'; end if;
  update public.permissions set status=p_decision,reviewed_by=v_actor,reviewed_at=clock_timestamp() where id=p_permission_id;
  delete from public.notifications n
  where n.employee_id=v_actor and n.kind in ('permissions','leave_request')
    and (n.request_id=p_permission_id or (p_notification_id is not null and n.id=p_notification_id and (n.request_id is null or n.request_id=p_permission_id)));
  return jsonb_build_object('success',true,'permission_id',p_permission_id,'employee_id',v_request.employee_id,'status',p_decision,
    'action_label',case when p_decision='approved' then 'تم القبول' else 'تم الرفض' end);
end;
$function$;

revoke all on function public.manager_decide_permission(uuid,text,uuid) from public,anon;
grant execute on function public.manager_decide_permission(uuid,text,uuid) to authenticated;
