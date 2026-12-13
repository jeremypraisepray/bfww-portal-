-- DEVELOPMENT ONLY. Creates the fictional Reyes family for testing, linked to a parent login you choose.
-- 1) Invite your own test email under Authentication → Users → Invite user and accept it.
-- 2) Put that email below and run this in the SQL Editor.
-- Remove before launch with the DELETE block at the bottom.
do $$
declare
  v_parent_email text := 'YOUR_TEST_EMAIL_HERE';
  v_parent uuid;
  v_household uuid;
  v_mateo uuid;
  v_lia uuid;
begin
  select id into v_parent from public.profiles where email = v_parent_email;
  if v_parent is null then raise exception 'No account for %. Invite and accept it first.', v_parent_email; end if;

  insert into public.households (name) values ('[DEMO] Reyes') returning id into v_household;
  insert into public.household_guardians (household_id, profile_id, is_primary) values (v_household, v_parent, true);

  insert into public.students (household_id, first_name, last_name, date_of_birth)
    values (v_household, 'Mateo', 'Reyes', date '2017-03-01') returning id into v_mateo;
  insert into public.students (household_id, first_name, last_name, date_of_birth)
    values (v_household, 'Lia', 'Reyes', date '2020-06-01') returning id into v_lia;
  insert into public.enrollments (student_id) values (v_mateo), (v_lia);
  insert into public.student_programs (student_id, program_id, is_primary)
    select v_mateo, id, true from public.programs where code = 'beginners';
  insert into public.student_programs (student_id, program_id, is_primary)
    select v_lia, id, true from public.programs where code = 'boom_baps';
end $$;

-- Cleanup (run before launch):
-- delete from public.attendance_records where student_id in (select s.id from public.students s join public.households h on h.id = s.household_id where h.name like '[DEMO]%');
-- delete from public.reservations       where student_id in (select s.id from public.students s join public.households h on h.id = s.household_id where h.name like '[DEMO]%');
-- delete from public.student_programs   where student_id in (select s.id from public.students s join public.households h on h.id = s.household_id where h.name like '[DEMO]%');
-- delete from public.enrollments        where student_id in (select s.id from public.students s join public.households h on h.id = s.household_id where h.name like '[DEMO]%');
-- delete from public.students           where household_id in (select id from public.households where name like '[DEMO]%');
-- delete from public.household_guardians where household_id in (select id from public.households where name like '[DEMO]%');
-- delete from public.households         where name like '[DEMO]%';
