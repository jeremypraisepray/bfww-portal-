-- 0005: scheduled jobs (pg_cron). Supabase includes pg_cron; this migration enables it.

create extension if not exists pg_cron;

-- Every 15 minutes: reserved students who never checked in become no-shows after class ends.
select cron.schedule('bfww-mark-no-shows', '*/15 * * * *', $$select public.mark_no_shows()$$);

-- Every night at 2:00 AM Central (08:00 UTC): keep 8 weeks of classes generated ahead.
select cron.schedule(
  'bfww-generate-sessions', '0 8 * * *',
  $$select public.generate_sessions(public.chicago_date(), public.chicago_date() + 56)$$
);
