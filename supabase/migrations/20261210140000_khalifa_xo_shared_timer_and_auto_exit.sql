-- Shared XO match timer, player presence, and automatic close on exit.
alter table public.xo_games
  add column if not exists match_started_at timestamptz,
  add column if not exists player_x_last_seen timestamptz,
  add column if not exists player_o_last_seen timestamptz,
  add column if not exists match_ended_at timestamptz,
  add column if not exists end_reason text;

alter table public.xo_games drop constraint if exists xo_games_status_check;
alter table public.xo_games
  add constraint xo_games_status_check
  check (status in ('invited','active','finished','draw','rejected','abandoned'));

update public.xo_games
set match_started_at = coalesce(match_started_at, created_at, clock_timestamp()),
    player_x_last_seen = coalesce(player_x_last_seen, updated_at, created_at),
    player_o_last_seen = coalesce(player_o_last_seen, updated_at, created_at)
where status = 'active';

create index if not exists xo_games_active_presence_idx
  on public.xo_games(status, player_x_last_seen, player_o_last_seen)
  where status = 'active';

create or replace function public.xo_respond_invite(p_game_id uuid,p_accept boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_count integer;
  v_now timestamptz := clock_timestamp();
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select id into v_id
  from public.employees
  where user_id=auth.uid() and role='employee' and active=true
  limit 1;

  if v_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  update public.xo_games
  set status = case when p_accept then 'active' else 'rejected' end,
      current_turn = case when p_accept then player_x_id else null end,
      match_started_at = case when p_accept then v_now else null end,
      player_x_last_seen = case when p_accept then v_now else null end,
      player_o_last_seen = case when p_accept then v_now else null end,
      match_ended_at = null,
      end_reason = null,
      updated_at = v_now
  where id=p_game_id
    and player_o_id=v_id
    and status='invited';

  get diagnostics v_count=row_count;
  if v_count=0 then
    raise exception 'الدعوة لم تعد متاحة أو لا تخص حسابك';
  end if;
end;
$function$;

create or replace function public.xo_ping_game(p_game_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_game public.xo_games%rowtype;
  v_now timestamptz := clock_timestamp();
  v_other_seen timestamptz;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select id into v_id
  from public.employees
  where user_id=auth.uid() and role='employee' and active=true
  limit 1;

  if v_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  select * into v_game
  from public.xo_games
  where id=p_game_id
  for update;

  if not found or v_game.status <> 'active' then
    return false;
  end if;

  if v_id = v_game.player_x_id then
    v_other_seen := v_game.player_o_last_seen;
    update public.xo_games
      set player_x_last_seen=v_now, updated_at=v_now
      where id=p_game_id;
  elsif v_id = v_game.player_o_id then
    v_other_seen := v_game.player_x_last_seen;
    update public.xo_games
      set player_o_last_seen=v_now, updated_at=v_now
      where id=p_game_id;
  else
    raise exception 'المشاهد لا يملك صلاحية إرسال نبض المباراة';
  end if;

  if coalesce(v_other_seen, v_game.match_started_at, v_game.created_at) < v_now - interval '60 seconds' then
    update public.xo_games
    set status='abandoned',
        current_turn=null,
        match_ended_at=v_now,
        end_reason='opponent_disconnected',
        updated_at=v_now
    where id=p_game_id and status='active';
    return false;
  end if;

  return true;
end;
$function$;

create or replace function public.xo_leave_game(p_game_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select id into v_id
  from public.employees
  where user_id=auth.uid() and role='employee' and active=true
  limit 1;

  if v_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  update public.xo_games
  set status='abandoned',
      current_turn=null,
      match_ended_at=clock_timestamp(),
      end_reason='player_left',
      updated_at=clock_timestamp()
  where id=p_game_id
    and status='active'
    and v_id in (player_x_id, player_o_id);
end;
$function$;

create or replace function public.xo_get_game(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_employee_id uuid;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select id into v_employee_id
  from public.employees
  where user_id=auth.uid() and role='employee' and active=true
  limit 1;

  if v_employee_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  select jsonb_build_object(
    'id',g.id,
    'player_x_id',g.player_x_id,
    'player_o_id',g.player_o_id,
    'player_x_name',x.name,
    'player_o_name',o.name,
    'player_x_wins',coalesce(sx.wins,0),
    'player_o_wins',coalesce(so.wins,0),
    'board',to_jsonb(g.board),
    'current_turn',g.current_turn,
    'status',g.status,
    'winner_id',g.winner_id,
    'winner_name',w.name,
    'next_game_id',g.next_game_id,
    'match_started_at',g.match_started_at,
    'match_ended_at',g.match_ended_at,
    'end_reason',g.end_reason
  )
  into v_result
  from public.xo_games g
  join public.employees x on x.id=g.player_x_id
  join public.employees o on o.id=g.player_o_id
  left join public.employees w on w.id=g.winner_id
  left join public.xo_player_stats sx on sx.employee_id=g.player_x_id
  left join public.xo_player_stats so on so.employee_id=g.player_o_id
  where g.id=p_game_id
    and (g.status in ('active','finished','draw','abandoned') or g.player_x_id=v_employee_id or g.player_o_id=v_employee_id);

  if v_result is null then
    raise exception 'المباراة غير موجودة أو لا تملك صلاحية مشاهدتها';
  end if;

  return v_result;
end;
$function$;

create or replace function public.xo_next_round(p_game_id uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_game public.xo_games%rowtype;
  v_next uuid;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select id into v_id
  from public.employees
  where user_id=auth.uid() and role='employee' and active=true
  limit 1;

  if v_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  select * into v_game
  from public.xo_games
  where id=p_game_id
  for update;

  if not found or v_id not in (v_game.player_x_id,v_game.player_o_id) then
    raise exception 'أنت لست لاعبًا في هذه المباراة';
  end if;

  if v_game.status not in ('finished','draw') or v_game.match_ended_at is not null then
    raise exception 'الجولة لم تنتهِ بعد أو أن المباراة أُغلقت';
  end if;

  if v_game.next_game_id is not null then
    return v_game.next_game_id;
  end if;

  insert into public.xo_games(
    player_x_id,player_o_id,current_turn,status,
    match_started_at,player_x_last_seen,player_o_last_seen
  )
  values(
    v_game.player_x_id,v_game.player_o_id,v_game.player_x_id,'active',
    v_game.match_started_at,v_game.player_x_last_seen,v_game.player_o_last_seen
  )
  returning id into v_next;

  update public.xo_games
  set next_game_id=v_next,updated_at=clock_timestamp()
  where id=p_game_id;

  return v_next;
end;
$function$;

create or replace function public.xo_list_games()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_result jsonb;
  v_now timestamptz := clock_timestamp();
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select id into v_id
  from public.employees
  where user_id=auth.uid() and role='employee' and active=true
  limit 1;

  if v_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  update public.xo_games
  set status='abandoned',
      current_turn=null,
      match_ended_at=v_now,
      end_reason='player_disconnected',
      updated_at=v_now
  where status='active'
    and (
      coalesce(player_x_last_seen,match_started_at,created_at) < v_now - interval '60 seconds'
      or coalesce(player_o_last_seen,match_started_at,created_at) < v_now - interval '60 seconds'
    );

  select coalesce(
    jsonb_agg(jsonb_build_object(
      'id',g.id,
      'player_x_id',g.player_x_id,
      'player_o_id',g.player_o_id,
      'player_x_name',x.name,
      'player_o_name',o.name,
      'updated_at',g.updated_at
    ) order by g.updated_at desc),
    '[]'::jsonb
  )
  into v_result
  from public.xo_games g
  join public.employees x on x.id=g.player_x_id
  join public.employees o on o.id=g.player_o_id
  where g.status='active';

  return v_result;
end;
$function$;

revoke all on function public.xo_ping_game(uuid) from public,anon;
revoke all on function public.xo_leave_game(uuid) from public,anon;
grant execute on function public.xo_ping_game(uuid) to authenticated;
grant execute on function public.xo_leave_game(uuid) to authenticated;
