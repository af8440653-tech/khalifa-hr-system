alter table public.attendance
  add column if not exists attendance_status text not null default 'present',
  add column if not exists notes text;
update public.work_settings set start_time=time '14:00',end_time=time '17:00' where id=true;
create or replace function public.employee_check_in(p_latitude double precision,p_longitude double precision)
returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_employee_id uuid;v_lat double precision;v_lon double precision;v_radius integer;v_distance double precision;v_now timestamp;v_id uuid;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_employee_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_employee_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 v_now:=clock_timestamp() at time zone 'Africa/Cairo';
 if extract(isodow from v_now::date)=5 then raise exception 'النهارده الجمعة يا غبي';end if;
 if v_now::time<time '10:00' then raise exception 'تسجيل الحضور يفتح الساعة 10:00 صباحًا';end if;
 if v_now::time>=time '15:00' then raise exception 'انتهت فترة تسجيل الحضور (الساعة 3:00 مساءً)';end if;
 if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90 or p_longitude not between -180 and 180 then raise exception 'تعذر تحديد موقعك. فعّل خدمة الموقع وحاول مرة أخرى';end if;
 select latitude,longitude,radius_m into v_lat,v_lon,v_radius from public.work_location_settings where id=true;
 if v_lat is null or v_lon is null then raise exception 'لم يتم إعداد موقع مقر الشركة بعد. تواصل مع الإدارة';end if;
 v_distance:=6371000*2*asin(sqrt(power(sin(radians(p_latitude-v_lat)/2),2)+cos(radians(v_lat))*cos(radians(p_latitude))*power(sin(radians(p_longitude-v_lon)/2),2)));
 if v_distance>v_radius then raise exception 'أنت خارج نطاق مقر الشركة. المسافة التقريبية: % متر',round(v_distance)::integer;end if;
 if exists(select 1 from public.attendance where employee_id=v_employee_id and work_date=v_now::date) then raise exception 'تم تسجيل حضورك اليوم بالفعل';end if;
 insert into public.attendance(employee_id,work_date,check_in,attendance_status,notes) values(v_employee_id,v_now::date,clock_timestamp(),'present',null) returning id into v_id;
 return v_id;
end;$function$;
revoke all on function public.employee_check_in(double precision,double precision) from public,anon;
grant execute on function public.employee_check_in(double precision,double precision) to authenticated;
create or replace function public.employee_check_out()
returns uuid language plpgsql security definer set search_path to '' as $function$
declare v_employee_id uuid;v_attendance_id uuid;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول أولاً';end if;
 select id into v_employee_id from public.employees where user_id=auth.uid() and role='employee' and active=true limit 1;
 if v_employee_id is null then raise exception 'حساب موظف نشط غير موجود';end if;
 if extract(isodow from (clock_timestamp() at time zone 'Africa/Cairo')::date)=5 then raise exception 'النهارده الجمعة يا غبي';end if;
 select id into v_attendance_id from public.attendance where employee_id=v_employee_id and work_date=(clock_timestamp() at time zone 'Africa/Cairo')::date and check_in is not null and check_out is null for update;
 if v_attendance_id is null then raise exception 'لا يوجد تسجيل حضور مفتوح لهذا اليوم';end if;
 update public.attendance set check_out=clock_timestamp(),attendance_status='complete' where id=v_attendance_id;
 return v_attendance_id;
end;$function$;
revoke all on function public.employee_check_out() from public,anon;
grant execute on function public.employee_check_out() to authenticated;
