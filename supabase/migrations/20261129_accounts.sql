-- Run this AFTER the original supabase/schema.sql in Supabase SQL Editor.
alter table public.employees add column if not exists username text;
create unique index if not exists employees_username_lower_unique on public.employees(lower(username)) where username is not null;
-- Hussein is a trusted supervisor: he can see the team and attendance and review loans/permissions.
drop policy if exists "employees read own or admin" on public.employees;
drop policy if exists "employee own or admin reads" on public.employees;
create policy "employees own or management read" on public.employees for select to authenticated
using (user_id=auth.uid() or public.current_employee_role() in ('admin','hussein'));
drop policy if exists "attendance read own or admin" on public.attendance;
drop policy if exists "attendance own/admin read" on public.attendance;
create policy "attendance own or management read" on public.attendance for select to authenticated
using (employee_id=public.current_employee_id() or public.current_employee_role() in ('admin','hussein'));
-- Restrict employee attendance updates to setting check_out only; SQL grants still need to be limited.
revoke update on public.attendance from authenticated;
grant update(check_out) on public.attendance to authenticated;
drop policy if exists "employee updates own attendance" on public.attendance;
drop policy if exists "attendance own/admin update" on public.attendance;
create policy "employee closes own attendance" on public.attendance for update to authenticated
using (employee_id=public.current_employee_id() and check_out is null)
with check (employee_id=public.current_employee_id() and check_out is not null);
-- Ensure managers can read the team attendance. Employees retain only their own rows.
