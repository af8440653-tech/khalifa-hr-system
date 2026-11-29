-- Employee portal support: private notifications, centrally managed work hours, and auditable management actions.
-- Apply after schema.sql and 20261129_accounts.sql. Non-destructive: adds tables only.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id) on delete cascade,
  title text not null,
  body text not null,
  kind text not null default 'info' check (kind in ('info','attendance','loan','permission','schedule')),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_employee_created_idx
  on public.notifications(employee_id, created_at desc);

alter table public.notifications enable row level security;
drop policy if exists "employee reads own notifications" on public.notifications;
create policy "employee reads own notifications"
  on public.notifications for select to authenticated
  using (employee_id = public.current_employee_id()
    or public.current_employee_role() in ('admin','hussein'));

revoke all on public.notifications from authenticated;
grant select on public.notifications to authenticated;
grant update(read_at) on public.notifications to authenticated;
drop policy if exists "employee marks own notification read" on public.notifications;
create policy "employee marks own notification read"
  on public.notifications for update to authenticated
  using (employee_id = public.current_employee_id())
  with check (employee_id = public.current_employee_id());

-- A single active company schedule. Managers may change it; employees may only read it.
create table if not exists public.work_settings (
  id boolean primary key default true check (id = true),
  start_time time not null default '09:00',
  end_time time not null default '17:00',
  grace_minutes integer not null default 10 check (grace_minutes between 0 and 240),
  updated_by uuid references public.employees(id),
  updated_at timestamptz not null default now()
);
insert into public.work_settings(id) values (true) on conflict (id) do nothing;
alter table public.work_settings enable row level security;
drop policy if exists "authenticated read work settings" on public.work_settings;
create policy "authenticated read work settings"
  on public.work_settings for select to authenticated using (true);
drop policy if exists "management updates work settings" on public.work_settings;
create policy "management updates work settings"
  on public.work_settings for update to authenticated
  using (public.current_employee_role() in ('admin','hussein'))
  with check (public.current_employee_role() in ('admin','hussein'));
revoke all on public.work_settings from authenticated;
grant select on public.work_settings to authenticated;
grant update(start_time,end_time,grace_minutes,updated_by,updated_at) on public.work_settings to authenticated;

-- Append-only audit trail for actions issued by Hussein or the system.
create table if not exists public.command_events (
  id uuid primary key default gen_random_uuid(),
  actor_employee_id uuid not null references public.employees(id),
  target_employee_id uuid references public.employees(id),
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists command_events_created_idx on public.command_events(created_at desc);
alter table public.command_events enable row level security;
drop policy if exists "management reads command audit" on public.command_events;
create policy "management reads command audit"
  on public.command_events for select to authenticated
  using (public.current_employee_role() in ('admin','hussein'));
revoke all on public.command_events from authenticated;
grant select on public.command_events to authenticated;
