-- Run after supabase/schema.sql. Hardens row and column access for employee privacy.
alter table public.employees add column if not exists username text;
create unique index if not exists employees_username_lower_unique
  on public.employees(lower(username)) where username is not null;

-- Compatibility helpers used by the policies below.
create or replace function public.current_employee_id()
returns uuid language sql stable security definer set search_path=public
as $$ select public.my_employee_id() $$;

create or replace function public.current_employee_role()
returns text language sql stable security definer set search_path=public
as $$ select public.my_role() $$;

-- Employees see only their own profile; management can see the team.
drop policy if exists "employee own or admin reads" on public.employees;
drop policy if exists "employees own or management read" on public.employees;
create policy "employees own or management read"
on public.employees for select to authenticated
using (user_id=auth.uid() or public.current_employee_role() in ('admin','hussein'));

-- Attendance: employees can read their own rows; management can read the team.
drop policy if exists "attendance own/admin read" on public.attendance;
drop policy if exists "attendance own or management read" on public.attendance;
create policy "attendance own or management read"
on public.attendance for select to authenticated
using (employee_id=public.current_employee_id()
  or public.current_employee_role() in ('admin','hussein'));

-- Restrict employee check-in inserts and check-out updates to safe columns.
revoke insert, update on public.attendance from authenticated;
grant insert(employee_id,work_date,check_in) on public.attendance to authenticated;
grant update(check_out) on public.attendance to authenticated;
drop policy if exists "attendance own insert" on public.attendance;
create policy "employee starts own attendance"
on public.attendance for insert to authenticated
with check (employee_id=public.current_employee_id() and check_out is null);
drop policy if exists "attendance own/admin update" on public.attendance;
drop policy if exists "employee closes own attendance" on public.attendance;
create policy "employee closes own attendance"
on public.attendance for update to authenticated
using (employee_id=public.current_employee_id() and check_out is null)
with check (employee_id=public.current_employee_id() and check_out is not null);

-- Only management can change approval fields; employees can create pending requests.
revoke update on public.loans from authenticated;
grant update(status,approved_by,approved_at) on public.loans to authenticated;
drop policy if exists "reviewer approves loan" on public.loans;
create policy "reviewer approves loan"
on public.loans for update to authenticated
using (public.is_reviewer()) with check (public.is_reviewer());

revoke update on public.permissions from authenticated;
grant update(status,reviewed_by,reviewed_at) on public.permissions to authenticated;
drop policy if exists "reviewer updates permission" on public.permissions;
create policy "reviewer updates permission"
on public.permissions for update to authenticated
using (public.is_reviewer()) with check (public.is_reviewer());

-- Hussein may review team requests; employees retain access only to their own requests.
drop policy if exists "loan own/reviewer read" on public.loans;
create policy "loan own/reviewer read"
on public.loans for select to authenticated
using (employee_id=public.current_employee_id() or public.is_reviewer());
drop policy if exists "permission own/reviewer read" on public.permissions;
create policy "permission own/reviewer read"
on public.permissions for select to authenticated
using (employee_id=public.current_employee_id() or public.is_reviewer());
