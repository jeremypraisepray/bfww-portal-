-- 0003: business rules. Every write that families make goes through these functions,
-- which run in a single transaction and re-check access, eligibility and capacity.

-- ---------------------------------------------------------------------------
-- Small utilities
-- ---------------------------------------------------------------------------
create or replace function public.chicago_date(p_at timestamptz default now())
returns date language sql stable set search_path = '' as $$
  select (p_at at time zone 'America/Chicago')::date;
$$;

create or replace function public.age_on(p_dob date, p_on date)
returns int language sql immutable set search_path = '' as $$
  select case when p_dob is null then null
              else extract(year from age(p_on, p_dob))::int end;
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger enrollments_touch before update on public.enrollments
  for each row execute function public.touch_updated_at();
create trigger requests_touch before update on public.enrollment_requests
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- New auth users get a profile row automatically.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------
create or replace function public.write_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id text;
begin
  v_id := coalesce(
    (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id',
    (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'student_id',
    (case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'profile_id'
  );
  insert into public.audit_log (actor_id, action, table_name, record_id, before, after, reason)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    v_id,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
    nullif(current_setting('bfww.audit_reason', true), '')
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'attendance_records','enrollment_requests','staff_members','student_programs',
    'enrollments','reward_redemptions','policy_versions'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function public.write_audit()',
      t || '_audit', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Program assignment rules (enforced by the database, not just the UI)
--   * Intermediate and Champions never on the same student (exclusive_group)
--   * Age limits (Adults 18+, Hip-Hop 8+) when a date of birth is known
-- ---------------------------------------------------------------------------
create or replace function public.check_student_program()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_program public.programs;
  v_dob date;
  v_age int;
begin
  select * into v_program from public.programs where id = new.program_id;
  select date_of_birth into v_dob from public.students where id = new.student_id;
  v_age := public.age_on(v_dob, public.chicago_date());

  if v_program.exclusive_group is not null and exists (
    select 1 from public.student_programs sp
    join public.programs p on p.id = sp.program_id
    where sp.student_id = new.student_id
      and sp.program_id <> new.program_id
      and p.exclusive_group = v_program.exclusive_group
  ) then
    raise exception 'A student cannot be assigned to more than one program in group "%"', v_program.exclusive_group
      using errcode = 'P0001';
  end if;

  if v_age is not null and (
       (v_program.min_age is not null and v_age < v_program.min_age)
    or (v_program.max_age is not null and v_age > v_program.max_age)
  ) then
    raise exception '% is for ages % to %; this student is %',
      v_program.name, coalesce(v_program.min_age::text, 'any'), coalesce(v_program.max_age::text, 'any'), v_age
      using errcode = 'P0001';
  end if;

  return new;
end $$;

create trigger student_programs_rules before insert or update on public.student_programs
  for each row execute function public.check_student_program();

-- Is a student eligible for a program on a given date?
create or replace function public.student_is_eligible(p_student uuid, p_program uuid, p_on date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.students s
    join public.enrollments e on e.student_id = s.id and e.status = 'active'
    join public.programs p on p.id = p_program and p.active
    where s.id = p_student
      and s.archived_at is null
      and (
        -- age limits apply to every program when a birth date is known
        (p.min_age is null or public.age_on(s.date_of_birth, p_on) is null or public.age_on(s.date_of_birth, p_on) >= p.min_age)
        and (p.max_age is null or public.age_on(s.date_of_birth, p_on) is null or public.age_on(s.date_of_birth, p_on) <= p.max_age)
      )
      and (
        exists (select 1 from public.student_programs sp where sp.student_id = s.id and sp.program_id = p.id)
        -- programs open by age (Hip-Hop 8+) need a known birth date
        or (p.assignment = 'open_by_age' and s.date_of_birth is not null)
      )
  );
$$;

-- Seats taken = everyone checked in + reserved students who have not checked in yet.
create or replace function public.session_seats_taken(p_session uuid)
returns int language sql stable security definer set search_path = '' as $$
  select
    (select count(*) from public.attendance_records a
      where a.session_id = p_session and a.status = 'checked_in')
  + (select count(*) from public.reservations r
      where r.session_id = p_session and r.status = 'active'
        and not exists (select 1 from public.attendance_records a
                        where a.session_id = r.session_id and a.student_id = r.student_id
                          and a.status = 'checked_in'))
  ;
$$;

-- Seats taken for a list of sessions (schedule and roster screens).
create or replace function public.session_availability(p_sessions uuid[])
returns table (session_id uuid, capacity int, seats_taken int, checked_in int)
language sql stable security definer set search_path = '' as $$
  select cs.id, cs.capacity, public.session_seats_taken(cs.id),
         (select count(*)::int from public.attendance_records a
           where a.session_id = cs.id and a.status = 'checked_in')
  from public.class_sessions cs
  where cs.id = any (p_sessions);
$$;

-- ---------------------------------------------------------------------------
-- Check-in
-- ---------------------------------------------------------------------------

-- What can the caller check in right now? One row per (student, open eligible session).
create or replace function public.checkin_options()
returns table (
  student_id uuid,
  first_name text,
  session_id uuid,
  program_name text,
  starts_at timestamptz,
  ends_at timestamptz,
  reserved boolean,
  already_checked_in boolean,
  spots_left int
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.first_name, cs.id, p.name, cs.starts_at, cs.ends_at,
         exists (select 1 from public.reservations r
                 where r.session_id = cs.id and r.student_id = s.id and r.status = 'active'),
         exists (select 1 from public.attendance_records a
                 where a.session_id = cs.id and a.student_id = s.id and a.status = 'checked_in'),
         greatest(cs.capacity - public.session_seats_taken(cs.id), 0)
  from public.students s
  join public.class_sessions cs
    on cs.status = 'scheduled'
   and now() between cs.checkin_opens_at and cs.ends_at
  join public.programs p on p.id = cs.program_id
  where public.can_act_for_student(s.id)
    and public.student_is_eligible(s.id, cs.program_id, cs.session_date)
  order by s.first_name, cs.starts_at;
$$;

-- Check in one or more students in one submission.
-- p_items: [{"student_id": "...", "session_id": "..."}, ...]
-- p_studio_token: the token from the studio QR code (method 'qr'); null = home-screen check-in ('app').
-- Result per item: 'checked_in' | 'already_checked_in' | 'full' | 'not_eligible' | 'window_closed' | 'not_allowed'
-- A retry after a dropped connection returns 'already_checked_in' with the original time, never a duplicate.
create or replace function public.check_in(p_items jsonb, p_studio_token text default null)
returns table (student_id uuid, session_id uuid, result text, attendance_id uuid, checked_in_at timestamptz)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_item jsonb;
  v_student uuid;
  v_session public.class_sessions;
  v_res public.reservations;
  v_existing public.attendance_records;
  v_new public.attendance_records;
  v_method public.attendance_method := 'app';
  v_token text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 10 then
    raise exception 'Choose between 1 and 10 students' using errcode = '22023';
  end if;

  if p_studio_token is not null then
    select value #>> '{}' into v_token from public.app_settings where key = 'studio_checkin_token';
    if v_token is not null and v_token = p_studio_token then
      v_method := 'qr';
    end if;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_student := (v_item ->> 'student_id')::uuid;
    student_id := v_student;
    session_id := (v_item ->> 'session_id')::uuid;
    attendance_id := null;
    checked_in_at := null;

    if not public.can_act_for_student(v_student) then
      result := 'not_allowed'; return next; continue;
    end if;

    -- Lock the session so concurrent check-ins cannot overfill it.
    select * into v_session from public.class_sessions where id = session_id for update;
    if not found or v_session.status <> 'scheduled' then
      result := 'not_eligible'; return next; continue;
    end if;

    select * into v_existing from public.attendance_records a
      where a.session_id = v_session.id and a.student_id = v_student and a.status = 'checked_in';
    if found then
      result := 'already_checked_in'; attendance_id := v_existing.id; checked_in_at := v_existing.checked_in_at;
      return next; continue;
    end if;

    if now() < v_session.checkin_opens_at or now() > v_session.ends_at then
      result := 'window_closed'; return next; continue;
    end if;

    if not public.student_is_eligible(v_student, v_session.program_id, v_session.session_date) then
      result := 'not_eligible'; return next; continue;
    end if;

    select * into v_res from public.reservations r
      where r.session_id = v_session.id and r.student_id = v_student and r.status = 'active';

    -- Walk-ins need a free seat. Reserved students already hold one.
    if v_res.id is null and public.session_seats_taken(v_session.id) >= v_session.capacity then
      result := 'full'; return next; continue;
    end if;

    insert into public.attendance_records (session_id, student_id, reservation_id, source, method, recorded_by)
    values (v_session.id, v_student, v_res.id,
            case when v_res.id is null then 'walk_in' else 'reserved' end::public.attendance_source,
            v_method, auth.uid())
    returning * into v_new;

    result := 'checked_in'; attendance_id := v_new.id; checked_in_at := v_new.checked_in_at;
    return next;
  end loop;
end $$;

-- Staff check-in from the roster. Overrides (full class, outside eligibility, closed window) need a reason.
create or replace function public.staff_check_in(
  p_student uuid, p_session uuid, p_override boolean default false, p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_session public.class_sessions;
  v_res public.reservations;
  v_id uuid;
begin
  if not (public.is_admin() or (public.is_staff() and public.teaches_session(p_session))) then
    raise exception 'Only staff for this class can check students in' using errcode = '42501';
  end if;
  if p_override and coalesce(btrim(p_reason), '') = '' then
    raise exception 'An override needs a reason' using errcode = '22023';
  end if;

  select * into v_session from public.class_sessions where id = p_session for update;
  if not found then raise exception 'Class not found' using errcode = 'P0002'; end if;

  select id into v_id from public.attendance_records
    where session_id = p_session and student_id = p_student and status = 'checked_in';
  if v_id is not null then return v_id; end if;

  select * into v_res from public.reservations
    where session_id = p_session and student_id = p_student and status = 'active';

  if not p_override then
    if v_session.status <> 'scheduled' then
      raise exception 'This class is cancelled' using errcode = 'P0001';
    end if;
    if not public.student_is_eligible(p_student, v_session.program_id, v_session.session_date) then
      raise exception 'Student is not eligible for this class' using errcode = 'P0001';
    end if;
    if v_res.id is null and public.session_seats_taken(p_session) >= v_session.capacity then
      raise exception 'Class is full' using errcode = 'P0001';
    end if;
  end if;

  perform set_config('bfww.audit_reason', coalesce(p_reason, ''), true);
  insert into public.attendance_records (session_id, student_id, reservation_id, source, method, recorded_by)
  values (p_session, p_student, v_res.id,
          case when v_res.id is null then 'walk_in' else 'reserved' end::public.attendance_source,
          case when p_override then 'override' else 'staff' end::public.attendance_method,
          auth.uid())
  returning id into v_id;

  -- A reservation previously marked no-show becomes attended.
  if v_res.id is null then
    update public.reservations set status = 'active'
      where session_id = p_session and student_id = p_student and status = 'no_show';
  end if;
  return v_id;
end $$;

-- Correct a mistaken check-in. The record is kept (voided), never deleted.
create or replace function public.void_attendance(p_attendance uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_row public.attendance_records;
begin
  select * into v_row from public.attendance_records where id = p_attendance for update;
  if not found then raise exception 'Record not found' using errcode = 'P0002'; end if;
  if not (public.is_admin() or (public.is_staff() and public.teaches_session(v_row.session_id))) then
    raise exception 'Only staff for this class can correct attendance' using errcode = '42501';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'A correction needs a reason' using errcode = '22023';
  end if;
  perform set_config('bfww.audit_reason', p_reason, true);
  update public.attendance_records
     set status = 'voided', void_reason = p_reason
   where id = p_attendance;
end $$;

-- ---------------------------------------------------------------------------
-- Reservations
-- ---------------------------------------------------------------------------
create or replace function public.reserve(p_student uuid, p_session uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_session public.class_sessions;
  v_id uuid;
begin
  if not public.can_act_for_student(p_student) then
    raise exception 'You cannot reserve for this student' using errcode = '42501';
  end if;

  select * into v_session from public.class_sessions where id = p_session for update;
  if not found or v_session.status <> 'scheduled' then
    raise exception 'This class is not available' using errcode = 'P0001';
  end if;
  if now() >= v_session.starts_at then
    raise exception 'This class has already started' using errcode = 'P0001';
  end if;
  if not public.student_is_eligible(p_student, v_session.program_id, v_session.session_date) then
    raise exception 'This student is not eligible for this class' using errcode = 'P0001';
  end if;

  select id into v_id from public.reservations
    where session_id = p_session and student_id = p_student and status = 'active';
  if v_id is not null then return v_id; end if;

  if public.session_seats_taken(p_session) >= v_session.capacity then
    raise exception 'This class is full' using errcode = 'P0001';
  end if;

  insert into public.reservations (session_id, student_id, created_by)
  values (p_session, p_student, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.cancel_reservation(p_reservation uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_res public.reservations;
  v_session public.class_sessions;
begin
  select * into v_res from public.reservations where id = p_reservation for update;
  if not found then raise exception 'Reservation not found' using errcode = 'P0002'; end if;
  if not (public.can_act_for_student(v_res.student_id) or public.is_admin()) then
    raise exception 'You cannot cancel this reservation' using errcode = '42501';
  end if;
  select * into v_session from public.class_sessions where id = v_res.session_id;
  if not public.is_admin() and now() >= v_session.checkin_opens_at then
    raise exception 'Check-in has opened; this reservation can no longer be cancelled' using errcode = 'P0001';
  end if;
  update public.reservations set status = 'cancelled', cancelled_at = now()
   where id = p_reservation and status = 'active';
end $$;

-- Reserved students who never checked in become no-shows once the class ends.
-- Unreserved students are never marked. Run every 15 minutes by pg_cron (0004).
create or replace function public.mark_no_shows()
returns int language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  update public.reservations r
     set status = 'no_show'
    from public.class_sessions cs
   where cs.id = r.session_id
     and r.status = 'active'
     and cs.ends_at < now()
     and not exists (select 1 from public.attendance_records a
                     where a.session_id = r.session_id and a.student_id = r.student_id
                       and a.status = 'checked_in');
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Schedule generation: turns recurring templates into dated sessions.
-- Days inside a closure are created as cancelled so families see "Closed".
-- ---------------------------------------------------------------------------
create or replace function public.generate_sessions(p_from date, p_to date)
returns int language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'Only administrators can generate sessions' using errcode = '42501';
  end if;

  with days as (
    select d::date as day from generate_series(p_from, p_to, interval '1 day') d
  ), inserted as (
    insert into public.class_sessions
      (template_id, program_id, session_date, starts_at, ends_at, checkin_opens_at, capacity, status, cancel_reason)
    select t.id, t.program_id, days.day,
           (days.day + t.start_time) at time zone 'America/Chicago',
           (days.day + t.end_time) at time zone 'America/Chicago',
           ((days.day + t.start_time) at time zone 'America/Chicago') - make_interval(mins => t.checkin_opens_minutes),
           t.capacity,
           case when c.id is null then 'scheduled' else 'cancelled' end::public.session_status,
           c.reason
    from public.class_templates t
    join days on extract(dow from days.day) = t.weekday
    left join lateral (
      select id, reason from public.closures
      where days.day between starts_on and ends_on limit 1
    ) c on true
    where t.active
      and days.day >= t.valid_from
      and (t.valid_to is null or days.day <= t.valid_to)
    on conflict (template_id, session_date) do nothing
    returning id, template_id
  ), instructors as (
    insert into public.session_instructors (session_id, staff_profile_id)
    select i.id, cti.staff_profile_id
    from inserted i
    join public.class_template_instructors cti on cti.template_id = i.template_id
    on conflict do nothing
    returning 1
  )
  select count(*) into v_count from inserted;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Membership notice: every membership bills on the 1st (Break Free, Dec 2026).
-- Days of notice = next invoice date - submission date, both as Chicago calendar dates.
-- ---------------------------------------------------------------------------
create or replace function public.notice_preview(p_at timestamptz default now())
returns table (invoice_date date, days_notice int, notice_ok boolean, deadline date)
language sql stable set search_path = '' as $$
  with d as (
    select public.chicago_date(p_at) as today,
           (date_trunc('month', public.chicago_date(p_at)) + interval '1 month')::date as invoice
  )
  select invoice, (invoice - today), (invoice - today) >= 14, (invoice - 14)
  from d;
$$;

create or replace function public.submit_enrollment_request(
  p_student uuid,
  p_type public.request_type,
  p_requested_start date,
  p_requested_return date default null,
  p_reason text default null,
  p_details text default null,
  p_policy_version uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_student public.students;
  v_policy uuid;
  v_notice record;
  v_id uuid;
begin
  if not public.can_act_for_student(p_student) then
    raise exception 'You cannot submit a request for this student' using errcode = '42501';
  end if;
  select * into v_student from public.students where id = p_student;

  -- Always record the policy version the family actually saw.
  select id into v_policy from public.policy_versions
   where id = coalesce(p_policy_version, (select id from public.policy_versions order by version desc limit 1));
  if v_policy is null then
    raise exception 'No membership policy has been published' using errcode = 'P0001';
  end if;

  select * into v_notice from public.notice_preview(now());

  insert into public.enrollment_requests (
    student_id, household_id, type, submitted_by, requested_start, requested_return,
    reason, details, policy_version_id, invoice_date, days_notice, notice_ok
  ) values (
    p_student, v_student.household_id, p_type, auth.uid(), p_requested_start,
    case when p_type = 'hold' then p_requested_return end,
    nullif(btrim(p_reason), ''), nullif(btrim(p_details), ''), v_policy,
    v_notice.invoice_date, v_notice.days_notice, v_notice.notice_ok
  ) returning id into v_id;

  insert into public.notifications (recipient_id, kind, title, body, link_path)
  select sm.profile_id, 'request_submitted',
         initcap(p_type::text) || ' request: ' || v_student.first_name || ' ' || v_student.last_name,
         case when v_notice.notice_ok then 'Meets 14-day notice' else 'Under 14 days notice — review needed' end,
         '/hq/requests/' || v_id
  from public.staff_members sm
  where sm.active and sm.role in ('owner', 'admin');

  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Safe settings for families (never exposes the studio check-in token).
-- ---------------------------------------------------------------------------
create or replace function public.portal_settings()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb)
  from public.app_settings
  where key in ('studio_name', 'social_links', 'after_hours', 'streak_min_classes_per_week');
$$;

-- ---------------------------------------------------------------------------
-- Execute permissions: signed-in users only; scheduled jobs are service-role only.
-- ---------------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.chicago_date(timestamptz), public.age_on(date, date),
  public.student_is_eligible(uuid, uuid, date), public.session_seats_taken(uuid), public.session_availability(uuid[]),
  public.checkin_options(), public.check_in(jsonb, text), public.staff_check_in(uuid, uuid, boolean, text),
  public.void_attendance(uuid, text), public.reserve(uuid, uuid), public.cancel_reservation(uuid),
  public.generate_sessions(date, date), public.notice_preview(timestamptz),
  public.submit_enrollment_request(uuid, public.request_type, date, date, text, text, uuid),
  public.portal_settings(),
  public.is_staff(), public.is_admin(), public.is_owner(), public.my_household_ids(),
  public.can_act_for_student(uuid), public.teaches_session(uuid),
  public.instructor_sees_student(uuid), public.can_view_student(uuid),
  public.announcement_visible_to_me(uuid)
to authenticated;
revoke execute on function public.mark_no_shows(), public.handle_new_user(), public.write_audit(), public.check_student_program(), public.touch_updated_at() from authenticated;
grant execute on function public.mark_no_shows() to service_role;
