-- Khalifa HR V1.6.2: fix checkout trigger and improve live XO rounds.
create or replace function public.enforce_attendance_clock()
returns trigger
language plpgsql
set search_path to 'public','pg_temp'
as $function$
declare v_start time; v_local timestamp; v_start_local timestamp;
begin
 if tg_op='INSERT' then
  if new.check_out is not null and new.check_in is null then
   new.check_out:=clock_timestamp(); new.check_in:=null;
   new.work_date:=(new.check_out at time zone 'Africa/Cairo')::date;
   new.is_late:=false; new.late_minutes:=0;
  else
   new.check_in:=clock_timestamp(); new.check_out:=null;
   new.work_date:=(new.check_in at time zone 'Africa/Cairo')::date;
   select start_time into v_start from public.work_settings where id=true;
   v_local:=new.check_in at time zone 'Africa/Cairo';
   v_start_local:=date_trunc('day',v_local)+coalesce(v_start,time '14:00');
   new.is_late:=v_local::time>coalesce(v_start,time '14:00');
   new.late_minutes:=case when new.is_late then greatest(1,ceil(extract(epoch from(v_local-v_start_local))/60)::integer) else 0 end;
  end if;
 else
  new.employee_id:=old.employee_id; new.work_date:=old.work_date;
  new.check_in:=old.check_in; new.is_late:=old.is_late; new.late_minutes:=old.late_minutes;
  if old.check_out is null and new.check_out is not null then new.check_out:=clock_timestamp();
  elsif old.check_out is not null then new.check_out:=old.check_out; end if;
 end if;
 return new;
end;$function$;

create or replace function public.employee_check_out()
returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_employee_id uuid;v_attendance_id uuid;v_now timestamptz:=clock_timestamp();
v_local timestamp:=v_now at time zone 'Africa/Cairo';v_work_date date:=(v_now at time zone 'Africa/Cairo')::date;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_employee_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_employee_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 if extract(isodow from v_work_date)=5 then raise exception 'النهارده الجمعة';end if;
 if v_local::time<time '15:00' then raise exception 'تسجيل الانصراف يفتح الساعة 3:00 مساءً';end if;
 insert into public.attendance(employee_id,work_date,check_in,check_out,attendance_status,notes)
 values(v_employee_id,v_work_date,null,v_now,'absent','تم تسجيل الانصراف دون تسجيل حضور')
 on conflict(employee_id,work_date) do update
 set check_out=excluded.check_out,
 attendance_status=case when public.attendance.check_in is null then 'absent' else 'complete' end,
 notes=case when public.attendance.check_in is null
  then case when coalesce(public.attendance.notes,'')='' then 'تم تسجيل الانصراف دون تسجيل حضور'
   when public.attendance.notes like '%تم تسجيل الانصراف دون تسجيل حضور%' then public.attendance.notes
   else public.attendance.notes||' · تم تسجيل الانصراف دون تسجيل حضور' end
  else public.attendance.notes end
 where public.attendance.check_out is null
 returning id into v_attendance_id;
 if v_attendance_id is null then raise exception 'تم تسجيل الانصراف اليوم بالفعل';end if;
 return v_attendance_id;
end;$function$;
revoke all on function public.employee_check_out() from public,anon;
grant execute on function public.employee_check_out() to authenticated;

alter table public.xo_games add column if not exists next_game_id uuid;
create unique index if not exists xo_games_next_game_id_uidx on public.xo_games(next_game_id) where next_game_id is not null;
do $do$ begin
 if not exists(select 1 from pg_constraint where conrelid='public.xo_games'::regclass and conname='xo_games_next_game_fk') then
  alter table public.xo_games add constraint xo_games_next_game_fk foreign key(next_game_id) references public.xo_games(id) on delete set null;
 end if;
end $do$;

create or replace function public.xo_list_employees()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_result jsonb;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'is_playing',
 exists(select 1 from public.xo_games g where g.status='active' and (g.player_x_id=e.id or g.player_o_id=e.id))) order by e.name),'[]'::jsonb)
 into v_result from public.employees e where e.role='employee' and e.active=true and e.id<>v_id;
 return v_result;
end;$function$;

create or replace function public.xo_list_games()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_result jsonb;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'player_x_id',g.player_x_id,'player_o_id',g.player_o_id,'player_x_name',x.name,'player_o_name',o.name,'updated_at',g.updated_at) order by g.updated_at desc),'[]'::jsonb)
 into v_result from public.xo_games g join public.employees x on x.id=g.player_x_id join public.employees o on o.id=g.player_o_id where g.status='active';
 return v_result;
end;$function$;

create or replace function public.xo_create_invite(p_opponent_id uuid)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_name text;v_target_name text;v_game_id uuid;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id,name into v_id,v_name from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 if p_opponent_id is null or p_opponent_id=v_id then raise exception 'اختار موظفًا آخر للعب معه';end if;
 select name into v_target_name from public.employees where id=p_opponent_id and role='employee' and active=true;
 if v_target_name is null then raise exception 'الموظف المطلوب غير متاح';end if;
 if exists(select 1 from public.xo_games g where g.status='active' and (g.player_x_id=p_opponent_id or g.player_o_id=p_opponent_id)) then raise exception 'الصديق ده بيلعب الآن. اختار موظفًا تاني.';end if;
 if exists(select 1 from public.xo_games g where g.status='invited' and g.player_o_id=p_opponent_id) then raise exception 'عند الصديق دعوة لعب معلقة بالفعل.';end if;
 insert into public.xo_games(player_x_id,player_o_id,current_turn,status) values(v_id,p_opponent_id,v_id,'invited') returning id into v_game_id;
 insert into public.notifications(employee_id,title,body,kind) values(p_opponent_id,'دعوة للعب XO','دعاك الموظف '||v_name||' للعب XO. افتح غرفة الألعاب واضغط قبول لبدء اللعب فورًا.','xo_invite');
 return v_game_id;
end;$function$;

create or replace function public.xo_get_game(p_game_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_employee_id uuid;v_result jsonb;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_employee_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_employee_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 select jsonb_build_object('id',g.id,'player_x_id',g.player_x_id,'player_o_id',g.player_o_id,'player_x_name',x.name,'player_o_name',o.name,'board',to_jsonb(g.board),'current_turn',g.current_turn,'status',g.status,'winner_id',g.winner_id,'winner_name',w.name,'next_game_id',g.next_game_id)
 into v_result from public.xo_games g join public.employees x on x.id=g.player_x_id join public.employees o on o.id=g.player_o_id left join public.employees w on w.id=g.winner_id
 where g.id=p_game_id and (g.status in('active','finished','draw') or g.player_x_id=v_employee_id or g.player_o_id=v_employee_id);
 if v_result is null then raise exception 'المباراة غير موجودة أو لا تملك صلاحية مشاهدتها';end if;
 return v_result;
end;$function$;

create or replace function public.xo_next_round(p_game_id uuid)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_game public.xo_games%rowtype;v_next uuid;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 select * into v_game from public.xo_games where id=p_game_id for update;
 if not found or v_id not in(v_game.player_x_id,v_game.player_o_id) then raise exception 'أنت لست لاعبًا في هذه المباراة';end if;
 if v_game.status not in('finished','draw') then raise exception 'الجولة لم تنتهِ بعد';end if;
 if v_game.next_game_id is not null then return v_game.next_game_id;end if;
 insert into public.xo_games(player_x_id,player_o_id,current_turn,status) values(v_game.player_x_id,v_game.player_o_id,v_game.player_x_id,'active') returning id into v_next;
 update public.xo_games set next_game_id=v_next where id=p_game_id;
 return v_next;
end;$function$;

revoke all on function public.xo_next_round(uuid) from public,anon;
grant execute on function public.xo_next_round(uuid) to authenticated;
revoke all on function public.xo_list_employees() from public,anon;
grant execute on function public.xo_list_employees() to authenticated;
revoke all on function public.xo_list_games() from public,anon;
grant execute on function public.xo_list_games() to authenticated;
revoke all on function public.xo_create_invite(uuid) from public,anon;
grant execute on function public.xo_create_invite(uuid) to authenticated;
revoke all on function public.xo_get_game(uuid) from public,anon;
grant execute on function public.xo_get_game(uuid) to authenticated;
