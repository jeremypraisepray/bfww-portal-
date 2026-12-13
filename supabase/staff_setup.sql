-- Run ONCE in the Supabase SQL Editor, after inviting each staff email under
-- Authentication → Users → Invite user. Safe to run again (it updates instead of duplicating).

-- 1. Roles
insert into public.staff_members (profile_id, role, display_name)
select p.id, v.role::public.staff_role, v.display_name
from (values
  ('engage@breakfreeworldwide.com', 'owner', 'Jeremy'),
  ('roxanne@breakfreeworldwide.com', 'admin', 'Roxanne'),
  ('moy@breakfreeworldwide.com',     'admin', 'Moy'),
  ('marcus@breakfreeworldwide.com',  'admin', 'Marcus'),
  ('isaac@breakfreeworldwide.com',   'admin', 'Isaac')
  -- , ('CEDDY_B_EMAIL_HERE', 'instructor', 'Ceddy B')   -- add once we have his email
) as v(email, role, display_name)
join public.profiles p on p.email = v.email
on conflict (profile_id) do update
  set role = excluded.role, display_name = excluded.display_name, active = true;

-- 2. Who teaches what (weekday: 2 Tue, 3 Wed, 4 Thu, 5 Fri, 6 Sat; null = every day it runs)
insert into public.class_template_instructors (template_id, staff_profile_id)
select t.id, sm.profile_id
from public.class_templates t
join public.programs pr on pr.id = t.program_id
join (values
  ('Marcus', 'boom_baps', null), ('Marcus', 'beginners', null), ('Marcus', 'intermediate', null),
  ('Isaac',  'boom_baps', null), ('Isaac',  'beginners', null), ('Isaac',  'intermediate', null),
  ('Jeremy', 'champions', 3),    ('Jeremy', 'champions', 6),
  ('Moy',    'champions', 2),    ('Moy',    'champions', 4),
  ('Moy',    'adults',    null),
  ('Ceddy B','hip_hop',   null)
) as a(display_name, code, weekday)
  on a.code = pr.code and (a.weekday is null or a.weekday = t.weekday)
join public.staff_members sm on sm.display_name = a.display_name
on conflict do nothing;

-- 3. Copy those assignments onto classes that are already generated.
insert into public.session_instructors (session_id, staff_profile_id)
select cs.id, cti.staff_profile_id
from public.class_sessions cs
join public.class_template_instructors cti on cti.template_id = cs.template_id
where cs.ends_at > now()
on conflict do nothing;

-- Check: everyone listed with their role
select sm.display_name, sm.role, p.email from public.staff_members sm join public.profiles p on p.id = sm.profile_id order by sm.role, sm.display_name;
