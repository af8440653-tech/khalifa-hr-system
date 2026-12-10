-- Khalifa HR: persistent XO wins and player routing.
-- Apply this migration before releasing the updated games/xo.html.

create table if not exists public.xo_player_stats (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  wins integer not null default 0 check (wins >= 0),
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.xo_player_stats enable row level security;
revoke all on table public.xo_player_stats from public, anon, authenticated;

create or replace function public.xo_my_profile()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_name text;
  v_wins integer;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select e.id, e.name, coalesce(s.wins, 0)
    into v_id, v_name, v_wins
  from public.employees e
  left join public.xo_player_stats s on s.employee_id = e.id
  where e.user_id = auth.uid()
    and e.role = 'employee'
    and e.active = true
  limit 1;

  if v_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  return jsonb_build_object(
    'id', v_id,
    'name', v_name,
    'wins', coalesce(v_wins, 0)
  );
end;
$function$;

create or replace function public.xo_create_invite(p_opponent_id uuid)
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_name text;
  v_target_name text;
  v_game_id uuid;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select id, name into v_id, v_name
  from public.employees
  where user_id = auth.uid()
    and role = 'employee'
    and active = true
  limit 1;

  if v_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  if p_opponent_id is null or p_opponent_id = v_id then
    raise exception 'اختار موظفًا آخر للعب معه';
  end if;

  if exists (
    select 1
    from public.xo_games g
    where g.status = 'active'
      and (g.player_x_id = v_id or g.player_o_id = v_id)
  ) then
    raise exception 'أنت داخل مباراة جارية بالفعل. أنهِ الجولة الحالية أولاً.';
  end if;

  select name into v_target_name
  from public.employees
  where id = p_opponent_id
    and role = 'employee'
    and active = true;

  if v_target_name is null then
    raise exception 'الموظف المطلوب غير متاح';
  end if;

  if exists (
    select 1
    from public.xo_games g
    where g.status = 'active'
      and (g.player_x_id = p_opponent_id or g.player_o_id = p_opponent_id)
  ) then
    raise exception 'الصديق ده بيلعب الآن. اختار موظفًا تاني.';
  end if;

  if exists (
    select 1
    from public.xo_games g
    where g.status = 'invited'
      and g.player_o_id = p_opponent_id
  ) then
    raise exception 'عند الصديق دعوة لعب معلقة بالفعل.';
  end if;

  insert into public.xo_games(player_x_id, player_o_id, current_turn, status)
  values (v_id, p_opponent_id, v_id, 'invited')
  returning id into v_game_id;

  insert into public.notifications(employee_id, title, body, kind)
  values (
    p_opponent_id,
    'دعوة للعب XO',
    'دعاك الموظف ' || v_name || ' للعب XO. اضغط قبول لتفتح المباراة المشتركة فورًا.',
    'xo_invite'
  );

  return v_game_id;
end;
$function$;

create or replace function public.xo_make_move(p_game_id uuid, p_cell_index integer)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_id uuid;
  v_game public.xo_games%rowtype;
  v_symbol text;
  v_other uuid;
  v_win boolean;
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول أولاً';
  end if;

  select id into v_id
  from public.employees
  where user_id = auth.uid()
    and role = 'employee'
    and active = true
  limit 1;

  if v_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  if p_cell_index is null or p_cell_index not between 0 and 8 then
    raise exception 'اختيار الخانة غير صحيح';
  end if;

  select * into v_game
  from public.xo_games
  where id = p_game_id
  for update;

  if not found or v_game.status <> 'active' then
    raise exception 'المباراة غير نشطة';
  end if;

  if v_game.current_turn <> v_id then
    raise exception 'ليس دورك في اللعب';
  end if;

  if v_id = v_game.player_x_id then
    v_symbol := 'X';
    v_other := v_game.player_o_id;
  elsif v_id = v_game.player_o_id then
    v_symbol := 'O';
    v_other := v_game.player_x_id;
  else
    raise exception 'أنت لست لاعبًا في هذه المباراة';
  end if;

  if v_game.board[p_cell_index + 1] <> '' then
    raise exception 'الخانة محجوزة بالفعل';
  end if;

  v_game.board[p_cell_index + 1] := v_symbol;

  v_win :=
    (v_game.board[1] = v_symbol and v_game.board[2] = v_symbol and v_game.board[3] = v_symbol)
    or (v_game.board[4] = v_symbol and v_game.board[5] = v_symbol and v_game.board[6] = v_symbol)
    or (v_game.board[7] = v_symbol and v_game.board[8] = v_symbol and v_game.board[9] = v_symbol)
    or (v_game.board[1] = v_symbol and v_game.board[4] = v_symbol and v_game.board[7] = v_symbol)
    or (v_game.board[2] = v_symbol and v_game.board[5] = v_symbol and v_game.board[8] = v_symbol)
    or (v_game.board[3] = v_symbol and v_game.board[6] = v_symbol and v_game.board[9] = v_symbol)
    or (v_game.board[1] = v_symbol and v_game.board[5] = v_symbol and v_game.board[9] = v_symbol)
    or (v_game.board[3] = v_symbol and v_game.board[5] = v_symbol and v_game.board[7] = v_symbol);

  update public.xo_games
  set board = v_game.board,
      status = case
        when v_win then 'finished'
        when array_position(v_game.board, '') is null then 'draw'
        else 'active'
      end,
      winner_id = case when v_win then v_id else null end,
      current_turn = case
        when v_win or array_position(v_game.board, '') is null then null
        else v_other
      end,
      updated_at = clock_timestamp()
  where id = p_game_id;

  -- The locked game row makes this increment exactly once per winning game.
  if v_win then
    insert into public.xo_player_stats(employee_id, wins, updated_at)
    values (v_id, 1, clock_timestamp())
    on conflict (employee_id) do update
      set wins = public.xo_player_stats.wins + 1,
          updated_at = clock_timestamp();
  end if;
end;
$function$;

revoke all on function public.xo_my_profile() from public, anon;
revoke all on function public.xo_create_invite(uuid) from public, anon;
revoke all on function public.xo_make_move(uuid, integer) from public, anon;
grant execute on function public.xo_my_profile() to authenticated;
grant execute on function public.xo_create_invite(uuid) to authenticated;
grant execute on function public.xo_make_move(uuid, integer) to authenticated;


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
  where user_id = auth.uid()
    and role = 'employee'
    and active = true
  limit 1;

  if v_employee_id is null then
    raise exception 'حساب موظف نشط غير موجود';
  end if;

  select jsonb_build_object(
    'id', g.id,
    'player_x_id', g.player_x_id,
    'player_o_id', g.player_o_id,
    'player_x_name', x.name,
    'player_o_name', o.name,
    'player_x_wins', coalesce(sx.wins, 0),
    'player_o_wins', coalesce(so.wins, 0),
    'board', to_jsonb(g.board),
    'current_turn', g.current_turn,
    'status', g.status,
    'winner_id', g.winner_id,
    'winner_name', w.name,
    'next_game_id', g.next_game_id
  )
  into v_result
  from public.xo_games g
  join public.employees x on x.id = g.player_x_id
  join public.employees o on o.id = g.player_o_id
  left join public.employees w on w.id = g.winner_id
  left join public.xo_player_stats sx on sx.employee_id = g.player_x_id
  left join public.xo_player_stats so on so.employee_id = g.player_o_id
  where g.id = p_game_id
    and (
      g.status in ('active', 'finished', 'draw')
      or g.player_x_id = v_employee_id
      or g.player_o_id = v_employee_id
    );

  if v_result is null then
    raise exception 'المباراة غير موجودة أو لا تملك صلاحية مشاهدتها';
  end if;

  return v_result;
end;
$function$;

revoke all on function public.xo_get_game(uuid) from public, anon;
grant execute on function public.xo_get_game(uuid) to authenticated;
