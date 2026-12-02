alter table public.notifications
  add column if not exists permission_request_id uuid references public.permissions(id) on delete cascade;
create index if not exists notifications_permission_request_id_idx
  on public.notifications(permission_request_id)
  where permission_request_id is not null;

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
        insert into public.notifications(employee_id,title,body,kind,request_id,permission_request_id)
        values (
          v_manager.id,v_title,v_body,
          case when tg_table_name = 'loans' then 'loan_request' else 'permissions' end,
          case when tg_table_name = 'loans' then new.id else null end,
          case when tg_table_name = 'permissions' then new.id else null end
        );
      end loop;
    end if;
    return new;
  end if;
  if old.status is distinct from new.status then
    insert into public.notifications(employee_id,title,body,kind,request_id,permission_request_id)
    values (
      new.employee_id,
      case when new.status = 'approved' then 'تمت الموافقة على طلبك' when new.status = 'rejected' then 'تم رفض طلبك' else 'تم تحديث طلبك' end,
      case when new.status = 'approved' then 'تم قبول طلب ' || case when tg_table_name = 'loans' then 'السلفة' else 'الإجازة' end || '.'
           when new.status = 'rejected' then 'تم رفض طلب ' || case when tg_table_name = 'loans' then 'السلفة' else 'الإجازة' end || '.'
           else 'الحالة الجديدة: ' || new.status end,
      case when tg_table_name = 'loans' then 'loan_decision' else 'permissions' end,
      case when tg_table_name = 'loans' then new.id else null end,
      case when tg_table_name = 'permissions' then new.id else null end
    );
  end if;
  return new;
end;
$function$;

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
  select p.* into v_request from public.permissions p where p.id=p_permission_id for update;
  if not found then raise exception 'Leave request was not found'; end if;
  if v_request.status <> 'pending' then raise exception 'This leave request has already been reviewed'; end if;
  update public.permissions set status=p_decision,reviewed_by=v_actor,reviewed_at=clock_timestamp() where id=p_permission_id;
  delete from public.notifications n
  where n.employee_id=v_actor and n.kind in ('permissions','leave_request')
    and (n.permission_request_id=p_permission_id or
         (p_notification_id is not null and n.id=p_notification_id and
          (n.permission_request_id is null or n.permission_request_id=p_permission_id)));
  return jsonb_build_object('success',true,'permission_id',p_permission_id,'employee_id',v_request.employee_id,'status',p_decision,
    'action_label',case when p_decision='approved' then 'تم القبول' else 'تم الرفض' end);
end;
$function$;
revoke all on function public.manager_decide_permission(uuid,text,uuid) from public,anon;
grant execute on function public.manager_decide_permission(uuid,text,uuid) to authenticated;
