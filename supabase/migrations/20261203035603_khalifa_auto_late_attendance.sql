-- Automatically mark employees who did not check in by 3:00 PM Cairo time.
-- Existing checkout timestamps are never overwritten or moved into check_in.
create or replace function public.mark_employee_late_attendance(p_now timestamptz default null)
returns integer language plpgsql security definer set search_path to ''
as $function$
declare
  v_now timestamptz := coalesce(p_now, clock_timestamp());
  v_cairo_now timestamp;
  v_work_date date;
  v_check_in timestamptz;
  v_late_minutes integer;
  v_inserted integer := 0;
  v_checkout_only integer := 0;
begin
  v_cairo_now := v_now at time zone 'Africa/Cairo';
  v_work_date := v_cairo_now::date;
  if extract(isodow from v_work_date) = 5 or v_cairo_now::time < time '15:00' then return 0; end if;
  v_check_in := (v_work_date + time '15:00') at time zone 'Africa/Cairo';
  v_late_minutes := greatest(0, floor(extract(epoch from (v_cairo_now - (v_work_date + time '15:00'))) / 60)::integer);
  update public.attendance as a
     set is_late = true, late_minutes = v_late_minutes, attendance_status = 'absent',
         notes = case when coalesce(a.notes, '') = '' then 'تأخير - لم يتم تسجيل الحضور حتى الساعة 3:00 مساءً'
                      else a.notes || ' · تأخير - لم يتم تسجيل الحضور حتى الساعة 3:00 مساءً' end
   where a.work_date = v_work_date and a.check_in is null and a.check_out is not null
     and coalesce(a.notes, '') not like '%تأخير - لم يتم تسجيل الحضور حتى الساعة 3:00 مساءً%';
  get diagnostics v_checkout_only = row_count;
  insert into public.attendance as current_attendance
    (employee_id, work_date, check_in, attendance_status, is_late, late_minutes, notes)
  select e.id, v_work_date, v_check_in, 'present', true, v_late_minutes,
         'تأخير - لم يتم تسجيل الحضور حتى الساعة 3:00 مساءً'
    from public.employees as e
   where e.active = true and e.role = 'employee'
     and not exists (
       select 1 from public.attendance as existing
        where existing.employee_id = e.id and existing.work_date = v_work_date
          and (existing.check_in is not null or existing.check_out is not null)
     )
  on conflict (employee_id, work_date) do update
     set check_in = excluded.check_in, attendance_status = 'present', is_late = true,
         late_minutes = excluded.late_minutes, notes = excluded.notes
   where current_attendance.check_in is null and current_attendance.check_out is null;
  get diagnostics v_inserted = row_count;
  return v_inserted + v_checkout_only;
end;
$function$;
revoke all on function public.mark_employee_late_attendance(timestamptz) from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname = 'khalifa-mark-late-attendance';
select cron.schedule('khalifa-mark-late-attendance', '* * * * *', 'select public.mark_employee_late_attendance();');
