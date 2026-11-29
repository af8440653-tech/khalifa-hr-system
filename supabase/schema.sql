create extension if not exists pgcrypto;
create table if not exists public.employees(id uuid primary key default gen_random_uuid(),user_id uuid unique references auth.users(id) on delete set null,name text not null,phone text,job_title text,salary numeric(12,2) not null default 0 check(salary>=0),hire_date date,role text not null default 'employee' check(role in('admin','hussein','employee')),active boolean not null default true,created_at timestamptz not null default now());
create table if not exists public.attendance(id uuid primary key default gen_random_uuid(),employee_id uuid not null references public.employees(id) on delete cascade,work_date date not null default (now() at time zone 'Africa/Cairo')::date,check_in timestamptz,check_out timestamptz,created_at timestamptz not null default now(),unique(employee_id,work_date));
create table if not exists public.loans(id uuid primary key default gen_random_uuid(),employee_id uuid not null references public.employees(id) on delete cascade,amount numeric(12,2) not null check(amount>0),reason text not null,status text not null default 'pending' check(status in('pending','approved','rejected')),approved_by uuid references public.employees(id),approved_at timestamptz,created_at timestamptz not null default now());
create table if not exists public.permissions(id uuid primary key default gen_random_uuid(),employee_id uuid not null references public.employees(id) on delete cascade,permission_date date not null,from_time time not null,to_time time not null,reason text not null,status text not null default 'pending' check(status in('pending','approved','rejected')),reviewed_by uuid references public.employees(id),reviewed_at timestamptz,created_at timestamptz not null default now(),check(to_time>from_time));
create table if not exists public.shifts(id uuid primary key default gen_random_uuid(),name text not null,start_time time not null,end_time time not null,grace_minutes int not null default 0,active boolean not null default true);
create or replace function public.my_employee_id() returns uuid language sql stable security definer set search_path=public as $$select id from employees where user_id=auth.uid() and active limit 1$$;
create or replace function public.my_role() returns text language sql stable security definer set search_path=public as $$select role from employees where user_id=auth.uid() and active limit 1$$;
create or replace function public.is_reviewer() returns boolean language sql stable security definer set search_path=public as $$select coalesce(public.my_role() in('admin','hussein'),false)$$;
alter table employees enable row level security;alter table attendance enable row level security;alter table loans enable row level security;alter table permissions enable row level security;alter table shifts enable row level security;
create policy "employee own or admin reads" on employees for select to authenticated using(user_id=auth.uid() or my_role()='admin');
create policy "admin manages employee records" on employees for all to authenticated using(my_role()='admin') with check(my_role()='admin');
create policy "attendance own/admin read" on attendance for select to authenticated using(employee_id=my_employee_id() or my_role()='admin');
create policy "attendance own insert" on attendance for insert to authenticated with check(employee_id=my_employee_id());
create policy "attendance own/admin update" on attendance for update to authenticated using(employee_id=my_employee_id() or my_role()='admin') with check(employee_id=my_employee_id() or my_role()='admin');
create policy "loan own/reviewer read" on loans for select to authenticated using(employee_id=my_employee_id() or is_reviewer());
create policy "loan own pending request" on loans for insert to authenticated with check(employee_id=my_employee_id() and status='pending');
create policy "reviewer approves loan" on loans for update to authenticated using(is_reviewer()) with check(is_reviewer());
create policy "permission own/reviewer read" on permissions for select to authenticated using(employee_id=my_employee_id() or is_reviewer());
create policy "permission own pending request" on permissions for insert to authenticated with check(employee_id=my_employee_id() and status='pending');
create policy "reviewer updates permission" on permissions for update to authenticated using(is_reviewer()) with check(is_reviewer());
create policy "authenticated read shifts" on shifts for select to authenticated using(true);
create policy "admin manages shifts" on shifts for all to authenticated using(my_role()='admin') with check(my_role()='admin');
-- أنشئ حسابات المستخدمين من Supabase Auth ثم اربط user_id بصف الموظف.
-- اجعل role='admin' لحساب المدير وrole='hussein' لحساب حسين.
