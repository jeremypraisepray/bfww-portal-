-- 0006: live updates for HQ rosters and messaging (Supabase Realtime respects row-level security).
alter publication supabase_realtime add table public.attendance_records, public.reservations, public.messages;
