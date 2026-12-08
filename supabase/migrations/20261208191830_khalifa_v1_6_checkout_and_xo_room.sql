-- Khalifa HR V1.6: 3 PM checkout and secure XO multiplayer.
-- Checkout-only records are allowed only when marked absent.
alter table public.attendance drop constraint if exists attendance_check;
alter table public.attendance add constraint attendance_check
  check (check_out is null or check_in is not null or attendance_status = 'absent');

-- Preserve check-in window, GPS/geofence, and duplicate prevention; only clean Friday wording.
create or replace function public.employee_check_in(p_latitude double precision,p_longitude double precision)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
 v_employee_id uuid; v_lat double precision; v_lon double precision; v_radius integer;
 v_distance double precision; v_now timestamp; v_id uuid;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
 select id into v_employee_id from public.employees
 where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_employee_id is null then raise exception 'حساب موظف نشط غير موجود'; end if;
 v_now:=clock_timestamp() at time zone 'Africa/Cairo';
 if extract(isodow from v_now::date)=5 then raise exception 'النهارده الجمعة'; end if;
 if v_now::time<time '10:00' then raise exception 'تسجيل الحضور يفتح الساعة 10:00 صباحًا'; end if;
 if v_now::time>=time '15:00' then raise exception 'انتهت فترة تسجيل الحضور (الساعة 3:00 مساءً)'; end if;
 if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then
  raise exception 'تعذر تحديد موقعك. فعّل خدمة الموقع وحاول مرة أخرى';
 end if;
 select latitude,longitude,radius_m into v_lat,v_lon,v_radius from public.work_location_settings where id=true;
 if v_lat is null or v_lon is null then raise exception 'لم يتم إعداد موقع مقر الشركة بعد. تواصل مع الإدارة'; end if;
 v_distance:=6371000*2*asin(sqrt(power(sin(radians(p_latitude-v_lat)/2),2)+cos(radians(v_lat))*cos(radians(p_latitude))*power(sin(radians(p_longitude-v_lon)/2),2)));
 if v_distance>v_radius then raise exception 'أنت خارج نطاق مقر الشركة. المسافة التقريبية: % متر',round(v_distance)::integer; end if;
 if exists(select 1 from public.attendance where employee_id=v_employee_id and work_date=v_now::date) then
  raise exception 'تم تسجيل حضورك اليوم بالفعل';
 end if;
 insert into public.attendance(employee_id,work_date,check_in,attendance_status,notes)
 values(v_employee_id,v_now::date,clock_timestamp(),'present',null) returning id into v_id;
 return v_id;
end;$function$;
revoke all on function public.employee_check_in(double precision,double precision) from public,anon;
grant execute on function public.employee_check_in(double precision,double precision) to authenticated;

create or replace function public.employee_check_out()
returns uuid language plpgsql security definer set search_path to '' as $function$
declare
 v_employee_id uuid; v_attendance_id uuid;
 v_now timestamptz:=clock_timestamp();
 v_local timestamp:=v_now at time zone 'Africa/Cairo';
 v_work_date date:=(v_now at time zone 'Africa/Cairo')::date;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً'; end if;
 select id into v_employee_id from public.employees
 where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_employee_id is null then raise exception 'حساب موظف نشط غير موجود'; end if;
 if extract(isodow from v_work_date)=5 then raise exception 'النهارده الجمعة'; end if;
 if v_local::time<time '15:00' then raise exception 'تسجيل الانصراف يفتح الساعة 3:00 مساءً'; end if;
 insert into public.attendance as current_attendance
 (employee_id,work_date,check_out,attendance_status,notes)
 values(v_employee_id,v_work_date,v_now,'absent','تم تسجيل الانصراف دون تسجيل حضور')
 on conflict(employee_id,work_date) do update
 set check_out=excluded.check_out,
     attendance_status=case when current_attendance.check_in is null then 'absent' else 'complete' end,
     notes=case when current_attendance.check_in is null
       then case when coalesce(current_attendance.notes,'')='' then 'تم تسجيل الانصراف دون تسجيل حضور'
                 when current_attendance.notes like '%تم تسجيل الانصراف دون تسجيل حضور%' then current_attendance.notes
                 else current_attendance.notes||' · تم تسجيل الانصراف دون تسجيل حضور' end
       else current_attendance.notes end
 where current_attendance.check_out is null
 returning id into v_attendance_id;
 if v_attendance_id is null then raise exception 'تم تسجيل الانصراف اليوم بالفعل'; end if;
 return v_attendance_id;
end;$function$;
revoke all on function public.employee_check_out() from public,anon;
grant execute on function public.employee_check_out() to authenticated;

create table if not exists public.xo_games(
 id uuid primary key default gen_random_uuid(),
 player_x_id uuid not null references public.employees(id) on delete cascade,
 player_o_id uuid not null references public.employees(id) on delete cascade,
 board text[] not null default array['','','','','','','','','']::text[],
 current_turn uuid references public.employees(id),
 status text not null default 'invited' check(status in('invited','active','finished','draw','rejected')),
 winner_id uuid references public.employees(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint xo_games_distinct_players check(player_x_id<>player_o_id),
 constraint xo_games_board_size check(cardinality(board)=9)
);
create index if not exists xo_games_status_created_idx on public.xo_games(status,created_at desc);
create index if not exists xo_games_player_o_status_idx on public.xo_games(player_o_id,status);
alter table public.xo_games enable row level security;
drop policy if exists xo_games_employee_read on public.xo_games;
create policy xo_games_employee_read on public.xo_games for select to authenticated using(
 exists(select 1 from public.employees e where e.user_id=(select auth.uid()) and e.role='employee' and e.active=true
 and (xo_games.status='active' or xo_games.player_x_id=e.id or xo_games.player_o_id=e.id))
);
grant select on public.xo_games to authenticated;
revoke insert,update,delete on public.xo_games from anon,authenticated;
do $do$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='xo_games') then
  alter publication supabase_realtime add table public.xo_games;
 end if;
end $do$;

create or replace function public.xo_my_profile()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_name text;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id,name into v_id,v_name from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 return jsonb_build_object('id',v_id,'name',v_name);
end;$function$;

create or replace function public.xo_list_employees()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_result jsonb;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'name',e.name) order by e.name),'[]'::jsonb) into v_result
 from public.employees e where e.role='employee' and e.active=true and e.id<>v_id;
 return v_result;
end;$function$;

create or replace function public.xo_list_invites()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_result jsonb;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'player_x_name',x.name,'player_o_name',o.name,'created_at',g.created_at) order by g.created_at desc),'[]'::jsonb) into v_result
 from public.xo_games g join public.employees x on x.id=g.player_x_id join public.employees o on o.id=g.player_o_id
 where g.player_o_id=v_id and g.status='invited';
 return v_result;
end;$function$;

create or replace function public.xo_list_games()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_result jsonb;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'player_x_name',x.name,'player_o_name',o.name,'updated_at',g.updated_at) order by g.updated_at desc),'[]'::jsonb) into v_result
 from public.xo_games g join public.employees x on x.id=g.player_x_id join public.employees o on o.id=g.player_o_id where g.status='active';
 return v_result;
end;$function$;

create or replace function public.xo_get_game(p_game_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare v_employee_id uuid;v_result jsonb;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_employee_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_employee_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 select jsonb_build_object('id',g.id,'player_x_id',g.player_x_id,'player_o_id',g.player_o_id,'player_x_name',x.name,'player_o_name',o.name,
 'board',to_jsonb(g.board),'current_turn',g.current_turn,'status',g.status,'winner_id',g.winner_id,'winner_name',w.name)
 into v_result from public.xo_games g join public.employees x on x.id=g.player_x_id join public.employees o on o.id=g.player_o_id
 left join public.employees w on w.id=g.winner_id
 where g.id=p_game_id and (g.status='active' or g.player_x_id=v_employee_id or g.player_o_id=v_employee_id);
 if v_result is null then raise exception 'المباراة غير موجودة أو لا تملك صلاحية مشاهدتها';end if;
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
 insert into public.xo_games(player_x_id,player_o_id,current_turn,status) values(v_id,p_opponent_id,v_id,'invited') returning id into v_game_id;
 insert into public.notifications(employee_id,title,body,kind)
 values(p_opponent_id,'دعوة للعب XO','دعاك الموظف '||v_name||' للعب XO. افتح غرفة الألعاب لقبول الدعوة.','xo_invite');
 return v_game_id;
end;$function$;

create or replace function public.xo_respond_invite(p_game_id uuid,p_accept boolean)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_count integer;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 update public.xo_games set status=case when p_accept then 'active' else 'rejected' end,current_turn=player_x_id,updated_at=clock_timestamp()
 where id=p_game_id and player_o_id=v_id and status='invited';
 get diagnostics v_count=row_count;
 if v_count=0 then raise exception 'الدعوة لم تعد متاحة أو لا تخص حسابك';end if;
end;$function$;

create or replace function public.xo_make_move(p_game_id uuid,p_cell_index integer)
returns void language plpgsql security definer set search_path to '' as $function$
declare v_id uuid;v_game public.xo_games%rowtype;v_symbol text;v_other uuid;v_win boolean;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 if p_cell_index is null or p_cell_index not between 0 and 8 then raise exception 'اختيار الخانة غير صحيح';end if;
 select * into v_game from public.xo_games where id=p_game_id for update;
 if not found or v_game.status<>'active' then raise exception 'المباراة غير نشطة';end if;
 if v_game.current_turn<>v_id then raise exception 'ليس دورك في اللعب';end if;
 if v_id=v_game.player_x_id then v_symbol:='X';v_other:=v_game.player_o_id;
 elsif v_id=v_game.player_o_id then v_symbol:='O';v_other:=v_game.player_x_id;
 else raise exception 'أنت لست لاعبًا في هذه المباراة';end if;
 if v_game.board[p_cell_index+1]<>'' then raise exception 'الخانة محجوزة بالفعل';end if;
 v_game.board[p_cell_index+1]:=v_symbol;
 v_win:=(v_game.board[1]=v_symbol and v_game.board[2]=v_symbol and v_game.board[3]=v_symbol)
 or(v_game.board[4]=v_symbol and v_game.board[5]=v_symbol and v_game.board[6]=v_symbol)
 or(v_game.board[7]=v_symbol and v_game.board[8]=v_symbol and v_game.board[9]=v_symbol)
 or(v_game.board[1]=v_symbol and v_game.board[4]=v_symbol and v_game.board[7]=v_symbol)
 or(v_game.board[2]=v_symbol and v_game.board[5]=v_symbol and v_game.board[8]=v_symbol)
 or(v_game.board[3]=v_symbol and v_game.board[6]=v_symbol and v_game.board[9]=v_symbol)
 or(v_game.board[1]=v_symbol and v_game.board[5]=v_symbol and v_game.board[9]=v_symbol)
 or(v_game.board[3]=v_symbol and v_game.board[5]=v_symbol and v_game.board[7]=v_symbol);
 update public.xo_games set board=v_game.board,
 status=case when v_win then 'finished' when array_position(v_game.board,'') is null then 'draw' else 'active' end,
 winner_id=case when v_win then v_id else null end,
 current_turn=case when v_win or array_position(v_game.board,'') is null then null else v_other end,
 updated_at=clock_timestamp() where id=p_game_id;
end;$function$;

revoke all on function public.xo_my_profile() from public,anon;
revoke all on function public.xo_list_employees() from public,anon;
revoke all on function public.xo_list_invites() from public,anon;
revoke all on function public.xo_list_games() from public,anon;
revoke all on function public.xo_get_game(uuid) from public,anon;
revoke all on function public.xo_create_invite(uuid) from public,anon;
revoke all on function public.xo_respond_invite(uuid,boolean) from public,anon;
revoke all on function public.xo_make_move(uuid,integer) from public,anon;
grant execute on function public.xo_my_profile() to authenticated;
grant execute on function public.xo_list_employees() to authenticated;
grant execute on function public.xo_list_invites() to authenticated;
grant execute on function public.xo_list_games() to authenticated;
grant execute on function public.xo_get_game(uuid) to authenticated;
grant execute on function public.xo_create_invite(uuid) to authenticated;
grant execute on function public.xo_respond_invite(uuid,boolean) to authenticated;
grant execute on function public.xo_make_move(uuid,integer) to authenticated;
