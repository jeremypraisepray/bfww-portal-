-- 0002: access helpers and row-level security.
-- Rule of thumb: parents and adult students READ their own family's rows directly,
-- and WRITE only through the functions in 0003 (which validate everything).
-- Staff access is decided by role. Hidden buttons in the UI are never the protection.

-- Staff-only notes on requests live in their own table so parents can never select them.
create table public.enrollment_request_notes (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.enrollment_requests (id) on delete cascade,
  author_id   uuid not null references public.profiles (id),
  body        text not null,
  created_at  timestamptz not null default now()
);
create index enrollment_request_notes_request_idx on public.enrollment_request_notes (request_id);
alter table public.enrollment_requests drop column internal_notes;

-- ---------------------------------------------------------------------------
-- Helper functions (security definer so they can look across tables safely)
-- ---------------------------------------------------------------------------
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_members
    where profile_id = auth.uid() and active
  );
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_members
    where profile_id = auth.uid() and active and role in ('owner', 'admin')
  );
$$;

create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_members
    where profile_id = auth.uid() and active and role = 'owner'
  );
$$;

-- Households the caller belongs to: as a guardian, or as an adult student with their own login.
create or replace function public.my_household_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select household_id from public.household_guardians where profile_id = auth.uid()
  union
  select household_id from public.students where profile_id = auth.uid();
$$;

-- Can the caller act for this student (check in, reserve, submit requests)?
-- Guardians can act for everyone in their household, including students 18+ (Break Free decision).
-- Adult students can act for themselves.
create or replace function public.can_act_for_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.students s
    where s.id = p_student
      and s.archived_at is null
      and (
        s.profile_id = auth.uid()
        or exists (
          select 1 from public.household_guardians g
          where g.household_id = s.household_id and g.profile_id = auth.uid()
        )
      )
  );
$$;

-- Does the caller teach this session?
create or replace function public.teaches_session(p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.session_instructors
    where session_id = p_session and staff_profile_id = auth.uid()
  );
$$;

-- Instructors see only students connected to the classes they teach.
create or replace function public.instructor_sees_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_staff() and (
    exists (
      select 1
      from public.student_programs sp
      join public.class_templates ct on ct.program_id = sp.program_id
      join public.class_template_instructors cti on cti.template_id = ct.id
      where sp.student_id = p_student and cti.staff_profile_id = auth.uid()
    )
    or exists (
      select 1 from public.attendance_records a
      join public.session_instructors si on si.session_id = a.session_id
      where a.student_id = p_student and si.staff_profile_id = auth.uid()
    )
    or exists (
      select 1 from public.reservations r
      join public.session_instructors si on si.session_id = r.session_id
      where r.student_id = p_student and si.staff_profile_id = auth.uid()
    )
  );
$$;

create or replace function public.can_view_student(p_student uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin()
      or public.can_act_for_student(p_student)
      or exists (select 1 from public.students s where s.id = p_student and s.profile_id = auth.uid())
      or public.instructor_sees_student(p_student);
$$;

-- Is this announcement aimed at the caller?
create or replace function public.announcement_visible_to_me(p_announcement uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.announcement_targets t
    where t.announcement_id = p_announcement
      and (
        t.target_type = 'all'
        or (t.target_type = 'household' and t.target_id in (select public.my_household_ids()))
        or (t.target_type = 'student' and t.target_id in (
              select s.id from public.students s
              where s.household_id in (select public.my_household_ids())))
        or (t.target_type = 'program' and t.target_id in (
              select sp.program_id from public.student_programs sp
              join public.students s on s.id = sp.student_id
              where s.household_id in (select public.my_household_ids())))
      )
  );
$$;

revoke execute on function
  public.is_staff(), public.is_admin(), public.is_owner(), public.my_household_ids(),
  public.can_act_for_student(uuid), public.teaches_session(uuid),
  public.instructor_sees_student(uuid), public.can_view_student(uuid),
  public.announcement_visible_to_me(uuid)
from public, anon;
grant execute on function
  public.is_staff(), public.is_admin(), public.is_owner(), public.my_household_ids(),
  public.can_act_for_student(uuid), public.teaches_session(uuid),
  public.instructor_sees_student(uuid), public.can_view_student(uuid),
  public.announcement_visible_to_me(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','staff_members','households','household_guardians','students','programs',
    'student_programs','enrollments','class_templates','class_template_instructors',
    'class_sessions','session_instructors','closures','events','reservations',
    'attendance_records','announcements','announcement_targets','announcement_reads',
    'conversations','messages','conversation_reads','notifications','policy_versions',
    'enrollment_requests','enrollment_request_notes','rewards','reward_achievements',
    'reward_redemptions','app_settings','ghl_submissions','audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Admins (owner + administrator) manage operational tables directly.
do $$
declare t text;
begin
  foreach t in array array[
    'households','household_guardians','students','programs','student_programs','enrollments',
    'class_templates','class_template_instructors','class_sessions','session_instructors',
    'closures','events','reservations','attendance_records','announcements',
    'announcement_targets','policy_versions','enrollment_requests','enrollment_request_notes',
    'rewards','reward_achievements','reward_redemptions','app_settings','profiles'
  ] loop
    execute format(
      'create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.is_staff()
  or id in (select g.profile_id from public.household_guardians g
            where g.household_id in (select public.my_household_ids()))
);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
-- Users may only change their own name and phone, never their email or id.
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;

create policy staff_read on public.staff_members for select to authenticated using (true);
create policy staff_owner_manage on public.staff_members for all to authenticated
  using (public.is_owner()) with check (public.is_owner());

create policy households_read on public.households for select to authenticated using (
  public.is_staff() or id in (select public.my_household_ids())
);
create policy guardians_read on public.household_guardians for select to authenticated using (
  public.is_staff() or household_id in (select public.my_household_ids())
);
create policy students_read on public.students for select to authenticated using (
  public.can_view_student(id)
);

-- ---------------------------------------------------------------------------
-- Programs, schedule (readable by every signed-in user)
-- ---------------------------------------------------------------------------
create policy programs_read on public.programs for select to authenticated using (true);
create policy student_programs_read on public.student_programs for select to authenticated using (
  public.can_view_student(student_id)
);
create policy enrollments_read on public.enrollments for select to authenticated using (
  public.can_view_student(student_id)
);
create policy templates_read on public.class_templates for select to authenticated using (true);
create policy template_instructors_read on public.class_template_instructors for select to authenticated using (true);
create policy sessions_read on public.class_sessions for select to authenticated using (true);
create policy session_instructors_read on public.session_instructors for select to authenticated using (true);
create policy closures_read on public.closures for select to authenticated using (true);
create policy events_read on public.events for select to authenticated using (published or public.is_staff());

-- ---------------------------------------------------------------------------
-- Reservations and attendance (writes go through functions only)
-- ---------------------------------------------------------------------------
create policy reservations_read on public.reservations for select to authenticated using (
  public.can_view_student(student_id) or public.teaches_session(session_id)
);
create policy attendance_read on public.attendance_records for select to authenticated using (
  public.can_view_student(student_id) or public.teaches_session(session_id)
);

-- ---------------------------------------------------------------------------
-- Announcements
-- ---------------------------------------------------------------------------
create policy announcements_read on public.announcements for select to authenticated using (
  public.is_staff()
  or (publish_at <= now() and archived_at is null and public.announcement_visible_to_me(id))
);
create policy announcement_targets_read on public.announcement_targets for select to authenticated using (
  public.is_staff() or public.announcement_visible_to_me(announcement_id)
);
create policy announcement_reads_own on public.announcement_reads for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Messaging: families talk to the studio; administrators run the shared inbox
-- ---------------------------------------------------------------------------
create policy conversations_read on public.conversations for select to authenticated using (
  public.is_admin() or household_id in (select public.my_household_ids())
);
create policy conversations_family_create on public.conversations for insert to authenticated with check (
  created_by = auth.uid()
  and household_id in (select public.my_household_ids())
  and (student_id is null or public.can_act_for_student(student_id))
);
create policy conversations_admin_update on public.conversations for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy conversations_admin_create on public.conversations for insert to authenticated
  with check (public.is_admin());

create policy messages_read on public.messages for select to authenticated using (
  exists (select 1 from public.conversations c
          where c.id = conversation_id
            and (public.is_admin() or c.household_id in (select public.my_household_ids())))
);
create policy messages_send on public.messages for insert to authenticated with check (
  sender_id = auth.uid()
  and is_auto = false
  and (
    (is_staff = false and exists (
        select 1 from public.conversations c
        where c.id = conversation_id and c.household_id in (select public.my_household_ids())))
    or (is_staff = true and public.is_admin())
  )
);
create policy conversation_reads_own on public.conversation_reads for all to authenticated
  using (profile_id = auth.uid()) with check (profile_id = auth.uid());

create policy notifications_own_read on public.notifications for select to authenticated
  using (recipient_id = auth.uid());
create policy notifications_own_update on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Policy versions and enrollment requests
-- ---------------------------------------------------------------------------
create policy policy_versions_read on public.policy_versions for select to authenticated using (true);
create policy requests_read on public.enrollment_requests for select to authenticated using (
  public.is_admin() or public.can_act_for_student(student_id)
);
-- enrollment_request_notes: admins only (covered by admin_all, no family policy on purpose).

-- ---------------------------------------------------------------------------
-- Rewards
-- ---------------------------------------------------------------------------
create policy rewards_read on public.rewards for select to authenticated using (true);
create policy achievements_read on public.reward_achievements for select to authenticated using (
  public.can_view_student(student_id)
);
create policy redemptions_read on public.reward_redemptions for select to authenticated using (
  exists (select 1 from public.reward_achievements a
          where a.id = achievement_id and public.can_view_student(a.student_id))
);

-- ---------------------------------------------------------------------------
-- Settings, integrations, audit
-- ---------------------------------------------------------------------------
-- app_settings holds the studio check-in token, so only staff read it directly.
-- Families get safe values through public.portal_settings() in 0003.
create policy settings_staff_read on public.app_settings for select to authenticated using (public.is_staff());
create policy ghl_admin_read on public.ghl_submissions for select to authenticated using (public.is_admin());
create policy audit_admin_read on public.audit_log for select to authenticated using (public.is_admin());

-- Nothing is ever readable without signing in.
revoke all on all tables in schema public from anon;
