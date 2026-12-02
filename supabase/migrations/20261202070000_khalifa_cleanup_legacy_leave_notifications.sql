-- Remove all manager-side notifications for a decided leave request, including legacy copies.
create or replace function public.manager_decide_permission(p_permission_id uuid,p_decision text,p_notification_id uuid default null)
returns jsonb language plpgsql set search_path to '' as $function$
declare v_actor uuid; v_request public.permissions%rowtype; v_employee_name text;
begin
 if not coalesce(private.is_manager(),false) then raise exception 'Only management can decide leave requests'; end if;
 if p_decision not in ('approved','rejected') then raise exception 'Decision must be approved or rejected'; end if;
 v_actor:=private.current_employee_id(); if v_actor is null then raise exception 'Manager profile is not available'; end if;
 select p.* into v_request from public.permissions p where p.id=p_permission_id for update;
 if not found then raise exception 'Leave request was not found'; end if;
 if v_request.status<>'pending' then raise exception 'This leave request has already been reviewed'; end if;
 select e.name into v_employee_name from public.employees e where e.id=v_request.employee_id;
 update public.permissions set status=p_decision,reviewed_by=v_actor,reviewed_at=clock_timestamp() where id=p_permission_id;
 delete from public.notifications n
 where n.employee_id=v_actor and n.kind in ('permissions','leave_request') and (
  n.permission_request_id=p_permission_id
  or (p_notification_id is not null and n.id=p_notification_id)
  or (n.permission_request_id is null and v_employee_name is not null
   and position(v_employee_name in coalesce(n.body,''))>0
   and ((v_request.permission_date is not null and position(to_char(v_request.permission_date,'YYYY-MM-DD') in coalesce(n.body,''))>0)
    or (v_request.from_day is not null and position(v_request.from_day in coalesce(n.body,''))>0 and (v_request.to_day is null or position(v_request.to_day in coalesce(n.body,''))>0)))
  )
 );
 return jsonb_build_object('success',true,'permission_id',p_permission_id,'employee_id',v_request.employee_id,'status',p_decision,'action_label',case when p_decision='approved' then 'تم القبول' else 'تم الرفض' end);
end; $function$;
revoke all on function public.manager_decide_permission(uuid,text,uuid) from public,anon;
grant execute on function public.manager_decide_permission(uuid,text,uuid) to authenticated;
