-- Khalifa HR: Ludo invitations, shared match state, and WebRTC signaling.
create table if not exists public.ludo_games (
 id uuid primary key default gen_random_uuid(),
 host_employee_id uuid not null references public.employees(id) on delete cascade,
 game_mode text not null check (game_mode in ('friends','team')),
 team_mode boolean not null default false,
 status text not null default 'inviting' check (status in ('inviting','active','finished','cancelled')),
 player_limit smallint not null check (player_limit between 2 and 4),
 game_state jsonb not null default '{}'::jsonb,
 revision bigint not null default 0,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 finished_at timestamptz
);
create table if not exists public.ludo_game_players (
 game_id uuid not null references public.ludo_games(id) on delete cascade,
 employee_id uuid not null references public.employees(id) on delete cascade,
 response_status text not null default 'pending' check (response_status in ('pending','accepted','declined')),
 invited_at timestamptz not null default now(),
 responded_at timestamptz,
 primary key (game_id,employee_id)
);
create index if not exists ludo_game_players_employee_status_idx on public.ludo_game_players(employee_id,response_status,invited_at desc);
create index if not exists ludo_games_status_created_idx on public.ludo_games(status,created_at desc);
create table if not exists public.ludo_signals (
 id uuid primary key default gen_random_uuid(),
 game_id uuid not null references public.ludo_games(id) on delete cascade,
 from_employee_id uuid not null references public.employees(id) on delete cascade,
 to_employee_id uuid not null references public.employees(id) on delete cascade,
 signal_type text not null check (signal_type in ('offer','answer','ice','hangup')),
 payload jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now()
);
create index if not exists ludo_signals_receiver_idx on public.ludo_signals(to_employee_id,created_at);

create or replace function private.ludo_is_member(p_game_id uuid,p_employee_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.ludo_game_players gp where gp.game_id=p_game_id and gp.employee_id=p_employee_id); $$;
create or replace function private.ludo_is_accepted_member(p_game_id uuid,p_employee_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.ludo_game_players gp where gp.game_id=p_game_id and gp.employee_id=p_employee_id and gp.response_status='accepted'); $$;

create or replace function private.protect_ludo_invite_update()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if old.game_id is distinct from new.game_id or old.employee_id is distinct from new.employee_id
    or old.response_status <> 'pending' or new.response_status not in ('accepted','declined') then
  raise exception 'غير مسموح بتعديل بيانات الدعوة';
 end if;
 new.responded_at := clock_timestamp();
 return new;
end;
$$;
drop trigger if exists protect_ludo_invite_update on public.ludo_game_players;
create trigger protect_ludo_invite_update before update on public.ludo_game_players
for each row execute function private.protect_ludo_invite_update();

create or replace function public.ludo_list_employees()
returns jsonb language plpgsql security definer set search_path=''
as $$
declare v_me uuid;
begin
 if auth.uid() is null or public.current_employee_role() is distinct from 'employee' then
  raise exception 'الدخول متاح لحسابات الموظفين فقط';
 end if;
 v_me := public.current_employee_id();
 return coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'avatar_url',e.avatar_url) order by e.name)
  from public.employees e where e.active=true and e.role='employee' and e.id<>v_me),'[]'::jsonb);
end;
$$;

create or replace function private.notify_ludo_invite()
returns trigger language plpgsql security definer set search_path=''
as $$
declare v_host uuid; v_name text;
begin
 if new.response_status <> 'pending' then return new; end if;
 select g.host_employee_id,e.name into v_host,v_name
 from public.ludo_games g join public.employees e on e.id=g.host_employee_id where g.id=new.game_id;
 if v_host is null or v_host=new.employee_id then return new; end if;
 insert into public.notifications(employee_id,title,body,kind)
 values(new.employee_id,'دعوة للعب ليدو',
  'دعاك '||coalesce(v_name,'زميلك')||' للعب ليدو. افتح غرفة الألعاب لقبول الدعوة. [LUDO:'||new.game_id::text||']',
  'ludo_invite');
 return new;
end;
$$;
drop trigger if exists notify_ludo_invite on public.ludo_game_players;
create trigger notify_ludo_invite after insert on public.ludo_game_players
for each row when (new.response_status='pending') execute function private.notify_ludo_invite();

alter table public.ludo_games enable row level security;
alter table public.ludo_game_players enable row level security;
alter table public.ludo_signals enable row level security;
drop policy if exists ludo_games_read_members on public.ludo_games;
create policy ludo_games_read_members on public.ludo_games for select to authenticated
using(host_employee_id=public.current_employee_id() or private.ludo_is_member(id,public.current_employee_id()));
drop policy if exists ludo_games_create_host on public.ludo_games;
create policy ludo_games_create_host on public.ludo_games for insert to authenticated
with check(host_employee_id=public.current_employee_id() and public.current_employee_role()='employee');
drop policy if exists ludo_games_update_members on public.ludo_games;
create policy ludo_games_update_members on public.ludo_games for update to authenticated
using(private.ludo_is_accepted_member(id,public.current_employee_id()))
with check(private.ludo_is_accepted_member(id,public.current_employee_id()));

drop policy if exists ludo_players_read_members on public.ludo_game_players;
create policy ludo_players_read_members on public.ludo_game_players for select to authenticated
using(employee_id=public.current_employee_id() or private.ludo_is_member(game_id,public.current_employee_id()));
drop policy if exists ludo_players_insert_host on public.ludo_game_players;
create policy ludo_players_insert_host on public.ludo_game_players for insert to authenticated
with check(exists(select 1 from public.ludo_games g where g.id=game_id and g.host_employee_id=public.current_employee_id()));
drop policy if exists ludo_players_respond_self on public.ludo_game_players;
create policy ludo_players_respond_self on public.ludo_game_players for update to authenticated
using(employee_id=public.current_employee_id() and response_status='pending')
with check(employee_id=public.current_employee_id() and response_status in ('accepted','declined'));

drop policy if exists ludo_signals_receive_member on public.ludo_signals;
create policy ludo_signals_receive_member on public.ludo_signals for select to authenticated
using(to_employee_id=public.current_employee_id() and private.ludo_is_accepted_member(game_id,public.current_employee_id()));
drop policy if exists ludo_signals_send_member on public.ludo_signals;
create policy ludo_signals_send_member on public.ludo_signals for insert to authenticated
with check(from_employee_id=public.current_employee_id()
 and private.ludo_is_accepted_member(game_id,public.current_employee_id())
 and private.ludo_is_accepted_member(game_id,to_employee_id)
 and from_employee_id<>to_employee_id);
drop policy if exists ludo_signals_delete_participant on public.ludo_signals;
create policy ludo_signals_delete_participant on public.ludo_signals for delete to authenticated
using(from_employee_id=public.current_employee_id() or to_employee_id=public.current_employee_id());

grant select,insert,update on public.ludo_games to authenticated;
grant select,insert,update on public.ludo_game_players to authenticated;
grant select,insert,delete on public.ludo_signals to authenticated;
revoke all on public.ludo_games,public.ludo_game_players,public.ludo_signals from anon;
revoke all on function public.ludo_list_employees() from public,anon;
grant execute on function public.ludo_list_employees() to authenticated;
revoke all on function private.ludo_is_member(uuid,uuid) from public,anon;
revoke all on function private.ludo_is_accepted_member(uuid,uuid) from public,anon;
grant execute on function private.ludo_is_member(uuid,uuid) to authenticated;
grant execute on function private.ludo_is_accepted_member(uuid,uuid) to authenticated;

do $$
begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ludo_games') then
  alter publication supabase_realtime add table public.ludo_games;
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ludo_game_players') then
  alter publication supabase_realtime add table public.ludo_game_players;
 end if;
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ludo_signals') then
  alter publication supabase_realtime add table public.ludo_signals;
 end if;
end;
$$;
