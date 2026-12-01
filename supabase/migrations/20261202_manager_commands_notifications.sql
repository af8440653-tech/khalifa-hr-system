-- Manager command transactions are atomic; scheduled assistant notifications stay employee-only.
grant insert on table public.notifications to authenticated;

create or replace function public.manager_record_employee_transaction(
  p_employee_id uuid, p_amount numeric, p_transaction_type text, p_reason text
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_actor uuid; v_employee_name text; v_loan_id uuid; v_label text;
begin
  if not coalesce(private.is_manager(), false) then raise exception 'Only management can record employee transactions'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Amount must be greater than zero'; end if;
  if p_transaction_type not in ('loan', 'deduction') then raise exception 'Transaction type must be loan or deduction'; end if;
  v_actor := private.current_employee_id();
  if v_actor is null then raise exception 'Manager profile is not available'; end if;
  select e.name into v_employee_name from public.employees e where e.id=p_employee_id and e.active=true and e.role='employee';
  if not found then raise exception 'Active employee was not found'; end if;
  v_label := case when p_transaction_type='deduction' then 'خصم' else 'سلفة' end;
  insert into public.loans(employee_id,amount,reason,status,approved_by,approved_at,transaction_type)
  values(p_employee_id,p_amount,coalesce(nullif(trim(p_reason),''),'حركة مالية مسجلة بواسطة الإدارة'),'approved',v_actor,now(),p_transaction_type)
  returning id into v_loan_id;
  insert into public.notifications(employee_id,title,body,kind)
  values(p_employee_id,case when p_transaction_type='deduction' then 'تم تسجيل خصم' else 'تم تسجيل سلفة جديدة' end,
    'تم تسجيل '||v_label||' بقيمة '||p_amount::text||' جنيه في سجلك بواسطة الإدارة. راجع سجل السلف والخصومات في حسابك.',p_transaction_type);
  return v_loan_id;
end; $$;
revoke all on function public.manager_record_employee_transaction(uuid,numeric,text,text) from public,anon;
grant execute on function public.manager_record_employee_transaction(uuid,numeric,text,text) to authenticated;

create or replace function private.notify_hr_request()
returns trigger language plpgsql security definer
set search_path to 'public','private','pg_temp' as $function$
declare v_manager record; v_employee_name text; v_title text; v_body text;
begin
  select name into v_employee_name from public.employees where id=new.employee_id;
  if tg_table_name='loans' then
    v_title:='طلب سلفة جديد'; v_body:='طلب سلفة من '||coalesce(v_employee_name,'موظف')||' بقيمة '||new.amount::text||' جنيه';
  else
    v_title:='طلب إذن جديد'; v_body:='طلب إذن من '||coalesce(v_employee_name,'موظف')||' بتاريخ '||new.permission_date::text;
  end if;
  if tg_op='INSERT' then
    if new.status='pending' then
      for v_manager in select id from public.employees where role in ('admin','hussein') and active loop
        insert into public.notifications(employee_id,title,body,kind) values(v_manager.id,v_title,v_body,tg_table_name);
      end loop;
    end if;
    return new;
  end if;
  if old.status is distinct from new.status then
    insert into public.notifications(employee_id,title,body,kind)
    values(new.employee_id,
      case when new.status='approved' then 'تمت الموافقة على طلبك' when new.status='rejected' then 'تم رفض طلبك' else 'تم تحديث طلبك' end,
      case when new.status='approved' then 'تمت الموافقة على '||case when tg_table_name='loans' then 'طلب السلفة' else 'طلب الإذن' end
           when new.status='rejected' then 'تم رفض '||case when tg_table_name='loans' then 'طلب السلفة' else 'طلب الإذن' end
           else 'الحالة الجديدة: '||new.status end,tg_table_name);
  end if;
  return new;
end; $function$;

create or replace function public.dispatch_khalifa_scheduled_notifications()
returns void language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare
 local_now timestamp:=timezone('Africa/Cairo',now()); local_day date:=local_now::date;
 hh int:=extract(hour from local_now)::int; mm int:=extract(minute from local_now)::int;
 n record; code text; title_text text; body_text text;
begin
 if mm<>0 and mm<>30 then return; end if;
 if hh=12 and mm=0 then
  code:='work_reminder_1200'; title_text:='رزان: تذكير بموعد الشغل';
  body_text:='صباح النشاط! فاضل ساعتين على بداية الشغل الساعة ٢ ظهرًا. جهّز نفسك ليوم ناجح.';
 elsif hh=13 and mm=30 then
  code:='work_reminder_1330'; title_text:='رزان: فاضل نصف ساعة';
  body_text:='تذكير أخير: بداية الشغل الساعة ٢ ظهرًا. نتمنى لك يومًا منظمًا وموفقًا.';
 elsif hh in (14,17,20) and mm=0 then
  code:='motivation_'||lpad(hh::text,2,'0'); title_text:='رسالة تحفيزية من رزان';
  body_text:=case hh when 14 then 'بداية قوية تصنع يومًا ناجحًا. ركّز على أولوياتك وابدأ بخطوة واضحة.'
    when 17 then 'أحسنت فيما أنجزته حتى الآن. خُد دقيقة رتّب أولوياتك وكمّل بنفس التركيز.'
    else 'كل إنجاز صغير بيقرّبنا من نتيجة كبيرة. راجع اللي خلصته وأنهِ يومك بإتقان.' end;
 else return; end if;
 for n in select id from public.employees where active=true and role='employee' loop
  insert into public.scheduled_notification_log(employee_id,local_date,notification_code)
  values(n.id,local_day,code) on conflict do nothing;
  if found then
   insert into public.notifications(employee_id,title,body,kind)
   values(n.id,title_text,body_text,case when code like 'work_%' then 'attendance' else 'motivation' end);
  end if;
 end loop;
end; $function$;

delete from public.notifications n using public.employees e
where n.employee_id=e.id and e.role in ('admin','hussein') and n.kind not in ('loans','permissions');
