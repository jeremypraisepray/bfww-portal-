-- Break Free Worldwide — Parent Portal & HQ
-- 0001: tables, types, constraints and indexes.
-- All timestamps are stored in UTC (timestamptz). Studio-local logic uses America/Chicago.

create extension if not exists citext;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.staff_role as enum ('owner', 'admin', 'instructor');
create type public.enrollment_status as enum ('active', 'hold', 'inactive', 'archived');
create type public.program_assignment as enum ('staff', 'open_by_age');
create type public.session_status as enum ('scheduled', 'cancelled');
create type public.reservation_status as enum ('active', 'cancelled', 'no_show');
create type public.attendance_source as enum ('reserved', 'walk_in');
create type public.attendance_method as enum ('qr', 'app', 'staff', 'override');
create type public.attendance_status as enum ('checked_in', 'voided');
create type public.announcement_category as enum (
  'important', 'schedule_change', 'closure', 'event', 'recital',
  'competition', 'rehearsal', 'reminder'
);
create type public.announcement_target_type as enum ('all', 'program', 'household', 'student');
create type public.conversation_status as enum ('open', 'resolved');
create type public.request_type as enum ('hold', 'cancellation');
create type public.request_status as enum ('submitted', 'under_review', 'approved', 'declined', 'completed');
create type public.reward_kind as enum ('classes', 'streak');

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       citext not null unique,
  full_name   text,
  phone       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.staff_members (
  profile_id    uuid primary key references public.profiles (id) on delete cascade,
  role          public.staff_role not null,
  display_name  text not null,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);

create table public.households (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  created_at   timestamptz not null default now(),
  archived_at  timestamptz
);

create table public.household_guardians (
  household_id  uuid not null references public.households (id) on delete cascade,
  profile_id    uuid not null references public.profiles (id) on delete cascade,
  relationship  text,
  is_primary    boolean not null default false,
  created_at    timestamptz not null default now(),
  primary key (household_id, profile_id)
);
create index household_guardians_profile_idx on public.household_guardians (profile_id);

create table public.students (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id),
  first_name          text not null,
  last_name           text not null,
  date_of_birth       date,
  -- Set when an adult student has their own login.
  profile_id          uuid unique references public.profiles (id) on delete set null,
  created_at          timestamptz not null default now(),
  archived_at         timestamptz,
  -- Set when identity is removed 2 months after cancellation (attendance rows are kept).
  identity_purged_at  timestamptz
);
create index students_household_idx on public.students (household_id);

-- ---------------------------------------------------------------------------
-- Programs and eligibility
-- ---------------------------------------------------------------------------
create table public.programs (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,
  name             text not null,
  min_age          int,
  max_age          int,
  assignment       public.program_assignment not null default 'staff',
  -- Students may hold at most one program per exclusive group (Intermediate / Champions).
  exclusive_group  text,
  sort_order       int not null default 0,
  active           boolean not null default true,
  check (min_age is null or max_age is null or min_age <= max_age)
);

create table public.student_programs (
  student_id   uuid not null references public.students (id) on delete cascade,
  program_id   uuid not null references public.programs (id),
  is_primary   boolean not null default false,
  assigned_at  timestamptz not null default now(),
  assigned_by  uuid references public.profiles (id),
  primary key (student_id, program_id)
);
create unique index student_programs_one_primary on public.student_programs (student_id) where is_primary;

create table public.enrollments (
  student_id    uuid primary key references public.students (id) on delete cascade,
  status        public.enrollment_status not null default 'active',
  enrolled_on   date not null default (now() at time zone 'America/Chicago')::date,
  cancelled_on  date,
  updated_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Schedule
-- ---------------------------------------------------------------------------
create table public.class_templates (
  id                     uuid primary key default gen_random_uuid(),
  program_id             uuid not null references public.programs (id),
  weekday                smallint not null check (weekday between 0 and 6), -- 0 = Sunday
  start_time             time not null,
  end_time               time not null,
  capacity               int not null default 25 check (capacity > 0),
  checkin_opens_minutes  int not null default 30 check (checkin_opens_minutes between 0 and 240),
  active                 boolean not null default true,
  valid_from             date not null default (now() at time zone 'America/Chicago')::date,
  valid_to               date,
  check (end_time > start_time)
);

create table public.class_template_instructors (
  template_id       uuid not null references public.class_templates (id) on delete cascade,
  staff_profile_id  uuid not null references public.staff_members (profile_id) on delete cascade,
  primary key (template_id, staff_profile_id)
);

create table public.class_sessions (
  id               uuid primary key default gen_random_uuid(),
  template_id      uuid references public.class_templates (id) on delete set null,
  program_id       uuid not null references public.programs (id),
  session_date     date not null,
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  checkin_opens_at timestamptz not null,
  capacity         int not null check (capacity > 0),
  status           public.session_status not null default 'scheduled',
  cancel_reason    text,
  created_at       timestamptz not null default now(),
  check (ends_at > starts_at),
  check (checkin_opens_at <= starts_at),
  unique (template_id, session_date)
);
create index class_sessions_date_idx on public.class_sessions (session_date);
create index class_sessions_window_idx on public.class_sessions (checkin_opens_at, ends_at);

create table public.session_instructors (
  session_id        uuid not null references public.class_sessions (id) on delete cascade,
  staff_profile_id  uuid not null references public.staff_members (profile_id) on delete cascade,
  primary key (session_id, staff_profile_id)
);
create index session_instructors_staff_idx on public.session_instructors (staff_profile_id);

create table public.closures (
  id          uuid primary key default gen_random_uuid(),
  starts_on   date not null,
  ends_on     date not null,
  reason      text not null,
  created_by  uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);

create table public.events (
  id                uuid primary key default gen_random_uuid(),
  title             text not null,
  description       text,
  starts_at         timestamptz not null,
  ends_at           timestamptz,
  location          text,
  image_path        text,
  registration_url  text,
  program_ids       uuid[],           -- null = all programs
  published         boolean not null default false,
  created_by        uuid references public.profiles (id),
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Reservations and attendance
-- ---------------------------------------------------------------------------
create table public.reservations (
  id            uuid primary key default gen_random_uuid(),
  session_id    uuid not null references public.class_sessions (id),
  student_id    uuid not null references public.students (id),
  status        public.reservation_status not null default 'active',
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  cancelled_at  timestamptz
);
-- One live reservation per student per session.
create unique index reservations_one_live on public.reservations (session_id, student_id) where status <> 'cancelled';
create index reservations_student_idx on public.reservations (student_id);

create table public.attendance_records (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.class_sessions (id),
  student_id      uuid not null references public.students (id),
  reservation_id  uuid references public.reservations (id),
  source          public.attendance_source not null,
  method          public.attendance_method not null,
  status          public.attendance_status not null default 'checked_in',
  checked_in_at   timestamptz not null default now(),   -- server time, never client time
  recorded_by     uuid references public.profiles (id),
  void_reason     text,
  created_at      timestamptz not null default now()
);
-- Duplicate check-ins are impossible: one checked-in record per student per session.
create unique index attendance_one_per_session on public.attendance_records (session_id, student_id) where status = 'checked_in';
create index attendance_student_idx on public.attendance_records (student_id, checked_in_at);
create index attendance_session_idx on public.attendance_records (session_id);

-- ---------------------------------------------------------------------------
-- Communication
-- ---------------------------------------------------------------------------
create table public.announcements (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  body          text not null,
  category      public.announcement_category not null default 'reminder',
  is_pinned     boolean not null default false,
  is_important  boolean not null default false,
  image_path    text,
  link_url      text,
  publish_at    timestamptz not null default now(),
  archived_at   timestamptz,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now()
);
create index announcements_publish_idx on public.announcements (publish_at desc);

create table public.announcement_targets (
  announcement_id  uuid not null references public.announcements (id) on delete cascade,
  target_type      public.announcement_target_type not null,
  target_id        uuid,
  check ((target_type = 'all') = (target_id is null))
);
create index announcement_targets_idx on public.announcement_targets (announcement_id);

create table public.announcement_reads (
  announcement_id  uuid not null references public.announcements (id) on delete cascade,
  profile_id       uuid not null references public.profiles (id) on delete cascade,
  read_at          timestamptz not null default now(),
  primary key (announcement_id, profile_id)
);

create table public.conversations (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references public.households (id),
  student_id       uuid references public.students (id),
  created_by       uuid not null references public.profiles (id),
  subject          text,
  status           public.conversation_status not null default 'open',
  assigned_to      uuid references public.staff_members (profile_id),
  last_message_at  timestamptz not null default now(),
  created_at       timestamptz not null default now()
);
create index conversations_household_idx on public.conversations (household_id);
create index conversations_inbox_idx on public.conversations (status, last_message_at desc);

create table public.messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  sender_id        uuid references public.profiles (id),
  body             text not null check (length(body) between 1 and 5000),
  is_staff         boolean not null default false,
  is_auto          boolean not null default false,
  created_at       timestamptz not null default now()
);
create index messages_conversation_idx on public.messages (conversation_id, created_at);

create table public.conversation_reads (
  conversation_id  uuid not null references public.conversations (id) on delete cascade,
  profile_id       uuid not null references public.profiles (id) on delete cascade,
  last_read_at     timestamptz not null default now(),
  primary key (conversation_id, profile_id)
);

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid not null references public.profiles (id) on delete cascade,
  kind          text not null,
  title         text not null,
  body          text,
  link_path     text,
  read_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Membership policy and enrollment requests
-- ---------------------------------------------------------------------------
create table public.policy_versions (
  id            uuid primary key default gen_random_uuid(),
  version       int not null unique,
  body          text not null,
  effective_at  timestamptz not null default now(),
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now()
);

create table public.enrollment_requests (
  id                        uuid primary key default gen_random_uuid(),
  student_id                uuid not null references public.students (id),
  household_id              uuid not null references public.households (id),
  type                      public.request_type not null,
  status                    public.request_status not null default 'submitted',
  submitted_by              uuid not null references public.profiles (id),
  submitted_at              timestamptz not null default now(),   -- the written-notice timestamp
  requested_start           date not null,
  requested_return          date,
  reason                    text,
  details                   text,
  policy_version_id         uuid not null references public.policy_versions (id),
  invoice_date              date not null,
  days_notice               int not null,
  notice_ok                 boolean not null,
  confirmed_effective_date  date,
  exception_approved        boolean not null default false,
  assigned_to               uuid references public.staff_members (profile_id),
  internal_notes            text,
  reviewed_at               timestamptz,
  updated_at                timestamptz not null default now(),
  check (type = 'hold' or requested_return is null),
  check (requested_return is null or requested_return >= requested_start)
);
create index enrollment_requests_status_idx on public.enrollment_requests (status, submitted_at desc);
create index enrollment_requests_student_idx on public.enrollment_requests (student_id);

-- ---------------------------------------------------------------------------
-- Rewards
-- ---------------------------------------------------------------------------
create table public.rewards (
  id                       uuid primary key default gen_random_uuid(),
  name                     text not null,
  description              text,
  kind                     public.reward_kind not null,
  threshold                int not null check (threshold > 0),
  program_ids              uuid[],     -- null = every program
  active                   boolean not null default true,
  expires_on               date,
  redemption_instructions  text,
  sort_order               int not null default 0,
  created_at               timestamptz not null default now()
);

create table public.reward_achievements (
  id           uuid primary key default gen_random_uuid(),
  reward_id    uuid not null references public.rewards (id),
  student_id   uuid not null references public.students (id),
  achieved_at  timestamptz not null default now(),
  voided_at    timestamptz,
  unique (reward_id, student_id)
);

create table public.reward_redemptions (
  id              uuid primary key default gen_random_uuid(),
  achievement_id  uuid not null unique references public.reward_achievements (id),
  redeemed_at     timestamptz not null default now(),
  confirmed_by    uuid references public.profiles (id)
);

-- ---------------------------------------------------------------------------
-- Settings, integrations and audit
-- ---------------------------------------------------------------------------
create table public.app_settings (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles (id)
);

create table public.ghl_submissions (
  id            uuid primary key default gen_random_uuid(),
  external_id   text unique,          -- GoHighLevel submission/contact id, makes retries idempotent
  received_at   timestamptz not null default now(),
  payload       jsonb not null,
  status        text not null default 'received' check (status in ('received', 'processed', 'flagged', 'failed')),
  error         text,
  household_id  uuid references public.households (id)
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  table_name  text not null,
  record_id   text,
  before      jsonb,
  after       jsonb,
  reason      text,
  created_at  timestamptz not null default now()
);
create index audit_log_record_idx on public.audit_log (table_name, record_id);
