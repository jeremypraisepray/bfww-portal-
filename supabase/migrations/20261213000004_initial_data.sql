-- 0004: Break Free's real starting configuration (not demo data).
-- Everything here can be changed later in HQ; nothing is hard-coded in the app.

-- Programs ------------------------------------------------------------------
insert into public.programs (code, name, min_age, max_age, assignment, exclusive_group, sort_order) values
  ('boom_baps',    'Boom Baps',    null, null, 'staff',       null,          10),
  ('beginners',    'Beginners',    null, null, 'staff',       null,          20),
  ('intermediate', 'Intermediate', null, null, 'staff',       'competitive', 30),
  ('champions',    'Champions',    null, null, 'staff',       'competitive', 40),
  ('adults',       'Adults',       18,   null, 'staff',       null,          50),
  ('hip_hop',      'Hip-Hop',      8,    null, 'open_by_age', null,          60);

-- Official recurring schedule (weekday: 2 = Tue ... 6 = Sat). Capacity 25, check-in opens 30 min early.
insert into public.class_templates (program_id, weekday, start_time, end_time, valid_from)
select p.id, s.weekday, s.start_time::time, s.end_time::time, date '2026-12-01'
from (values
  ('boom_baps',    2, '17:15', '18:00'), ('beginners', 2, '18:00', '19:00'),
  ('intermediate', 2, '19:00', '20:00'), ('champions', 2, '19:00', '20:00'),
  ('boom_baps',    3, '17:15', '18:00'), ('beginners', 3, '18:00', '19:00'),
  ('intermediate', 3, '19:00', '20:00'), ('champions', 3, '19:00', '20:00'),
  ('boom_baps',    4, '17:15', '18:00'), ('beginners', 4, '18:00', '19:00'),
  ('intermediate', 4, '19:00', '20:00'), ('champions', 4, '19:00', '20:00'),
  ('adults',       5, '18:00', '19:00'), ('hip_hop',   5, '19:00', '20:00'),
  ('beginners',    6, '10:00', '11:00'), ('boom_baps', 6, '10:15', '11:00'),
  ('intermediate', 6, '11:00', '12:00'), ('champions', 6, '11:00', '12:00')
) as s(code, weekday, start_time, end_time)
join public.programs p on p.code = s.code;

-- Settings ------------------------------------------------------------------
insert into public.app_settings (key, value) values
  ('studio_name', '"Break Free Worldwide — Pearland"'),
  ('studio_checkin_token', to_jsonb(replace(gen_random_uuid()::text, '-', ''))),
  ('billing_day', '1'),
  ('notice_days', '14'),
  ('streak_min_classes_per_week', '1'),
  ('retention_alert_days', '[7, 14, 30]'),
  ('archive_purge_months', '2'),
  ('social_links', '[
     {"label": "Website",   "url": "https://www.breakfreeworldwide.com/"},
     {"label": "Instagram", "url": "https://www.instagram.com/breakfreehouston"}
   ]'),
  ('after_hours', '{
     "message": "Thanks for your message. The studio is closed right now, and we''ll reply during our next studio hours.",
     "hours": {
       "tue": ["16:45", "20:30"], "wed": ["16:45", "20:30"], "thu": ["16:45", "20:30"],
       "fri": ["17:30", "20:30"], "sat": ["09:30", "12:30"]
     }
   }');

-- Membership policy, version 1 (displayed exactly as written) ---------------
insert into public.policy_versions (version, body) values (1,
'Membership tuition is billed according to the billing date selected at registration.

To cancel or pause a membership, written notice must be submitted to Break Free at least two weeks before the next scheduled invoice date. Notices received less than two weeks before the invoice date may not take effect until the following billing cycle.

Memberships remain active, and tuition remains due, until the required notice period has been completed. Failure to attend classes does not automatically cancel or pause membership.

Registration fees, tuition already paid, event fees, camp fees, merchandise, and other completed or reserved services are nonrefundable unless Break Free approves an exception in writing.');

-- Placeholder rewards (approved Dec 13, 2026; editable in HQ) --------------
insert into public.rewards (name, kind, threshold, redemption_instructions, sort_order) values
  ('Break Free sticker pack',      'classes', 10,  'Collect at the front desk.', 10),
  ('Embroidered Break Free patch', 'classes', 25,  'Collect at the front desk.', 20),
  ('Break Free T-shirt',           'classes', 50,  'Collect at the front desk.', 30),
  ('Break Free hoodie',            'classes', 100, 'Collect at the front desk.', 40),
  ('Break Free wristband',         'streak',  4,   'Collect at the front desk.', 50),
  ('Bring-a-friend class pass',    'streak',  8,   'Show this at the front desk when your friend arrives.', 60),
  ('Break Free cap',               'streak',  12,  'Collect at the front desk.', 70);

-- First 8 weeks of dated classes.
select public.generate_sessions(public.chicago_date(), public.chicago_date() + 56);
