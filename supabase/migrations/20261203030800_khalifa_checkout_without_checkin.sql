-- Permit one checkout per employee and Cairo workday, even when no check-in exists.
-- Existing check-in records and historical attendance rows are preserved.
create or replace function public.employee_check_out()
returns uuid
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_employee_id uuid;
  v_attendance_id uuid;
  v_now timestamptz := clock_timestamp();
  v_work_date date := (v_now at time zone 'Africa/Cairo')::date;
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

  if extract(isodow from v_work_date) = 5 then
    raise exception 'النهارده الجمعة يا غبي';
  end if;

  insert into public.attendance as current_attendance
    (employee_id, work_date, check_out, attendance_status, notes)
  values
    (v_employee_id, v_work_date, v_now, 'absent', 'تم تسجيل الانصراف دون تسجيل حضور')
  on conflict (employee_id, work_date) do update
    set check_out = excluded.check_out,
        attendance_status = case
          when current_attendance.check_in is null then 'absent'
          else 'complete'
        end,
        notes = case
          when current_attendance.check_in is null then
            case
              when coalesce(current_attendance.notes, '') = '' then 'تم تسجيل الانصراف دون تسجيل حضور'
              else current_attendance.notes || ' · تم تسجيل الانصراف دون تسجيل حضور'
            end
          else current_attendance.notes
        end
    where current_attendance.check_out is null
  returning id into v_attendance_id;

  if v_attendance_id is null then
    raise exception 'تم تسجيل الانصراف اليوم بالفعل';
  end if;

  return v_attendance_id;
end;
$function$;

revoke all on function public.employee_check_out() from public, anon;
grant execute on function public.employee_check_out() to authenticated;
