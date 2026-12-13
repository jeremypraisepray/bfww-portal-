import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

// Database tests: runs every migration on a throwaway local Postgres and checks the business rules.
// Usage: npm run test:db
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const DATA_DIR = path.join(os.tmpdir(), 'bfww-test-pg');

const MIG = path.join(ROOT, 'supabase/migrations');
const db = new EmbeddedPostgres({ databaseDir: DATA_DIR, user: 'postgres', password: 'pw', port: 54329, persistent: false });
let failures = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) failures++; };

async function main() {
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
  await db.initialise();
  await db.start();
  const c = new pg.Client({ host: 'localhost', port: 54329, user: 'postgres', password: 'pw', database: 'postgres' });
  await c.connect();
  try {
    await c.query(fs.readFileSync(path.join(ROOT, 'supabase/tests/bootstrap.sql'), 'utf8'));
    for (const f of fs.readdirSync(MIG).sort()) {
      if (f.includes('schedules') || f.includes('realtime')) continue; // pg_cron isn't available locally
      await c.query(fs.readFileSync(path.join(MIG, f), 'utf8'));
      console.log('migrated', f);
    }

    const q = (sql, p) => c.query(sql, p).then(r => r.rows);
    const sessions = await q(`select count(*)::int n, count(distinct session_date)::int days from class_sessions`);
    ok(sessions[0].n > 100, `generated ${sessions[0].n} sessions over ${sessions[0].days} days`);
    const prog = await q(`select count(*)::int n from programs`);
    ok(prog[0].n === 6, 'six programs');

    // People
    const mk = async (email, name) => (await q(`insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('full_name',$2::text)) returning id`, [email, name]))[0].id;
    const parentA = await mk('danielle@example.com', 'Danielle Reyes');
    const parentB = await mk('other@example.com', 'Other Parent');
    const admin = await mk('roxanne@breakfreeworldwide.com', 'Roxanne');
    const instructor = await mk('ceddy@example.com', 'Ceddy B');
    ok((await q(`select count(*)::int n from profiles`))[0].n === 4, 'profiles auto-created');
    await q(`insert into staff_members (profile_id, role, display_name) values ($1,'admin','Roxanne'), ($2,'instructor','Ceddy B')`, [admin, instructor]);

    const [hA] = await q(`insert into households (name) values ('Reyes') returning id`);
    const [hB] = await q(`insert into households (name) values ('Other') returning id`);
    await q(`insert into household_guardians (household_id, profile_id, is_primary) values ($1,$2,true), ($3,$4,true)`, [hA.id, parentA, hB.id, parentB]);
    const addStudent = async (h, first, dob, codes) => {
      const [s] = await q(`insert into students (household_id, first_name, last_name, date_of_birth) values ($1,$2,'Test',$3) returning id`, [h, first, dob]);
      await q(`insert into enrollments (student_id) values ($1)`, [s.id]);
      for (const code of codes) await q(`insert into student_programs (student_id, program_id, is_primary) select $1, id, $3 from programs where code=$2`, [s.id, code, code === codes[0]]);
      return s.id;
    };
    const mateo = await addStudent(hA.id, 'Mateo', '2017-03-01', ['beginners']);
    const lia = await addStudent(hA.id, 'Lia', '2020-06-01', ['boom_baps']);
    const otherKid = await addStudent(hB.id, 'Zoe', '2016-01-01', ['beginners']);

    // Exclusive group + age rules
    let err = null;
    try { await q(`insert into student_programs (student_id, program_id) select $1, id from programs where code='intermediate'`, [mateo]);
          await q(`insert into student_programs (student_id, program_id) select $1, id from programs where code='champions'`, [mateo]); }
    catch (e) { err = e.message; }
    ok(err && err.includes('more than one program'), 'Intermediate + Champions blocked');
    await q(`delete from student_programs where student_id=$1 and program_id=(select id from programs where code='intermediate')`, [mateo]);
    err = null;
    try { await q(`insert into student_programs (student_id, program_id) select $1, id from programs where code='adults'`, [lia]); } catch (e) { err = e.message; }
    ok(err && err.includes('Adults is for ages'), 'Adults blocked for a 6-year-old');

    // A Beginners session open right now, capacity 2
    const [beg] = await q(`insert into class_sessions (program_id, session_date, starts_at, ends_at, checkin_opens_at, capacity)
       select id, chicago_date(), now() + interval '10 min', now() + interval '70 min', now() - interval '20 min', 2 from programs where code='beginners' returning id`);
    const [bb] = await q(`insert into class_sessions (program_id, session_date, starts_at, ends_at, checkin_opens_at, capacity)
       select id, chicago_date(), now() + interval '15 min', now() + interval '60 min', now() - interval '15 min', 25 from programs where code='boom_baps' returning id`);
    const [hip] = await q(`insert into class_sessions (program_id, session_date, starts_at, ends_at, checkin_opens_at, capacity)
       select id, chicago_date(), now() + interval '15 min', now() + interval '60 min', now() - interval '15 min', 25 from programs where code='hip_hop' returning id`);
    await q(`insert into session_instructors (session_id, staff_profile_id) values ($1,$2)`, [beg.id, instructor]);

    const as = async (uid, fn) => {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
      await c.query('set local role authenticated');
      try { const r = await fn(); await c.query('commit'); return r; }
      catch (e) { await c.query('rollback'); throw e; }
    };

    // Options for parent A
    const opts = await as(parentA, () => q(`select * from checkin_options()`));
    const names = opts.map(o => `${o.first_name}:${o.program_name}`).sort();
    ok(JSON.stringify(names) === JSON.stringify(['Lia:Boom Baps', 'Mateo:Beginners', 'Mateo:Hip-Hop']), `parent sees only own eligible classes: ${names.join(', ')}`);

    // Multi-student check-in, QR token
    const token = (await q(`select value #>> '{}' t from app_settings where key='studio_checkin_token'`))[0].t;
    const items = JSON.stringify([{ student_id: mateo, session_id: beg.id }, { student_id: lia, session_id: bb.id }]);
    const r1 = await as(parentA, () => q(`select * from check_in($1::jsonb, $2)`, [items, token]));
    ok(r1.every(r => r.result === 'checked_in'), 'two students checked in at once: ' + r1.map(r => r.result).join(','));
    const methods = await q(`select distinct method::text m from attendance_records`);
    ok(methods.length === 1 && methods[0].m === 'qr', 'method recorded as qr');
    const r2 = await as(parentA, () => q(`select * from check_in($1::jsonb, $2)`, [items, token]));
    ok(r2.every(r => r.result === 'already_checked_in'), 'retry returns already_checked_in, no duplicate');
    ok((await q(`select count(*)::int n from attendance_records`))[0].n === 2, 'still exactly 2 attendance rows');

    // Parent B cannot check in parent A's kid
    const r3 = await as(parentB, () => q(`select * from check_in($1::jsonb, null)`, [JSON.stringify([{ student_id: lia, session_id: bb.id }])]));
    ok(r3[0].result === 'not_allowed', 'other family cannot check in someone else\'s child');

    // Capacity: beginners cap 2, Mateo in; Zoe takes the last seat; a third walk-in is refused
    const r4 = await as(parentB, () => q(`select * from check_in($1::jsonb, null)`, [JSON.stringify([{ student_id: otherKid, session_id: beg.id }])]));
    ok(r4[0].result === 'checked_in', 'second walk-in takes the last seat');
    const kid3 = await addStudent(hB.id, 'Max', '2015-01-01', ['beginners']);
    const r5 = await as(parentB, () => q(`select * from check_in($1::jsonb, null)`, [JSON.stringify([{ student_id: kid3, session_id: beg.id }])]));
    ok(r5[0].result === 'full', 'third walk-in refused: class full');

    // Staff override with reason
    err = null;
    try { await as(instructor, () => q(`select staff_check_in($1,$2,true,null)`, [kid3, beg.id])); } catch (e) { err = e.message; }
    ok(err && err.includes('needs a reason'), 'override without a reason refused');
    await as(instructor, () => q(`select staff_check_in($1,$2,true,'Sibling waiting, approved by Marcus')`, [kid3, beg.id]));
    const aud = await q(`select reason from audit_log where table_name='attendance_records' and reason is not null`);
    ok(aud.length === 1, 'override reason written to audit log');

    // RLS isolation
    const seenByB = await as(parentB, () => q(`select first_name from students order by 1`));
    ok(JSON.stringify(seenByB.map(s => s.first_name)) === JSON.stringify(['Max', 'Zoe']), 'parent B sees only their own students');
    const attSeenByB = await as(parentB, () => q(`select count(*)::int n from attendance_records`));
    ok(attSeenByB[0].n === 2, 'parent B sees only own attendance');
    err = null;
    try { await as(parentA, () => q(`insert into attendance_records (session_id, student_id, source, method) values ($1,$2,'walk_in','app')`, [hip.id, mateo])); } catch (e) { err = e.message; }
    ok(err && err.includes('row-level security'), 'parents cannot insert attendance directly');
    const settingsParent = await as(parentA, () => q(`select count(*)::int n from app_settings`));
    ok(settingsParent[0].n === 0, 'parents cannot read app_settings (token hidden)');
    const ps = await as(parentA, () => q(`select portal_settings() s`));
    ok(!JSON.stringify(ps[0].s).includes('checkin_token') && ps[0].s.social_links, 'portal_settings exposes safe values only');
    const instrStudents = await as(instructor, () => q(`select first_name from students order by 1`));
    ok(instrStudents.length > 0 && instrStudents.length <= 4, `instructor sees roster students only (${instrStudents.map(s => s.first_name).join(', ')})`);

    const av = await as(parentA, () => q(`select * from session_availability($1::uuid[])`, [[beg.id]]));
    ok(av[0].seats_taken === 3 && av[0].checked_in === 3, 'session_availability counts seats');

    // Reservations
    const [future] = await q(`select cs.id from class_sessions cs join programs p on p.id=cs.program_id where p.code='beginners' and cs.starts_at > now() + interval '1 day' and cs.status='scheduled' order by starts_at limit 1`);
    const resId = (await as(parentA, () => q(`select reserve($1,$2) id`, [mateo, future.id])))[0].id;
    const resAgain = (await as(parentA, () => q(`select reserve($1,$2) id`, [mateo, future.id])))[0].id;
    ok(resId === resAgain, 'duplicate reservation returns the same one');
    err = null;
    try { await as(parentA, () => q(`select reserve($1,$2)`, [lia, future.id])); } catch (e) { err = e.message; }
    ok(err && err.includes('not eligible'), 'cannot reserve outside eligibility');
    await as(parentA, () => q(`select cancel_reservation($1)`, [resId]));
    ok((await q(`select status::text s from reservations where id=$1`, [resId]))[0].s === 'cancelled', 'reservation cancelled');

    // No-shows: reserved for an ended session, never checked in
    const [past] = await q(`insert into class_sessions (program_id, session_date, starts_at, ends_at, checkin_opens_at, capacity)
       select id, chicago_date(), now() - interval '2 hours', now() - interval '1 hour', now() - interval '150 min', 25 from programs where code='beginners' returning id`);
    await q(`insert into reservations (session_id, student_id) values ($1,$2)`, [past.id, otherKid]);
    const n = (await q(`select mark_no_shows() n`))[0].n;
    ok(n === 1, 'one reserved student marked no-show after class ended');

    // Notice math (billing on the 1st)
    const np = await q(`select * from notice_preview('2026-12-18 23:40-06'::timestamptz)`);
    ok(np[0].days_notice === 14 && np[0].notice_ok && String(np[0].invoice_date.toISOString()).startsWith('2027-01-01'), 'Dec 18 11:40 PM → 14 days, meets');
    const np2 = await q(`select * from notice_preview('2026-12-19 00:05-06'::timestamptz)`);
    ok(np2[0].days_notice === 13 && !np2[0].notice_ok, 'Dec 19 12:05 AM → 13 days, flagged');
    const np3 = await q(`select deadline from notice_preview('2027-02-02 12:00-06'::timestamptz)`);
    ok(np3[0].deadline.toISOString().startsWith('2027-02-15'), 'February deadline is Feb 15');

    const reqId = (await as(parentA, () => q(`select submit_enrollment_request($1,'hold',date '2027-01-04', date '2027-02-01','Travel',null,null) id`, [lia])))[0].id;
    const req = await q(`select * from enrollment_requests where id=$1`, [reqId]);
    ok(req[0].policy_version_id && req[0].days_notice >= 0, 'request stored with policy version and notice');
    ok((await q(`select count(*)::int n from notifications where recipient_id=$1`, [admin]))[0].n === 1, 'admin notified of new request');
    const reqSeenByB = await as(parentB, () => q(`select count(*)::int n from enrollment_requests`));
    ok(reqSeenByB[0].n === 0, 'other family cannot see the request');
    err = null;
    try { await as(parentB, () => q(`select submit_enrollment_request($1,'cancellation',date '2027-01-01')`, [lia])); } catch (e) { err = e.message; }
    ok(err && err.includes('cannot submit'), 'other family cannot submit for Lia');

    // Staff setup script
    for (const e of ['engage@breakfreeworldwide.com','moy@breakfreeworldwide.com','marcus@breakfreeworldwide.com','isaac@breakfreeworldwide.com']) await mk(e, '');
    const staffRows = await c.query(fs.readFileSync(path.join(ROOT, 'supabase/staff_setup.sql'), 'utf8'));
    const roles = await q(`select display_name, role::text from staff_members order by display_name`);
    ok(roles.find(r => r.display_name === 'Jeremy')?.role === 'owner' && roles.filter(r => r.role === 'admin').length === 4, 'staff_setup: Jeremy owner, 4 admins (Roxanne, Moy, Marcus, Isaac)');
    const assigned = await q(`select sm.display_name, count(*)::int n from class_template_instructors cti join staff_members sm on sm.profile_id=cti.staff_profile_id group by 1 order by 1`);
    const m = Object.fromEntries(assigned.map(a => [a.display_name, a.n]));
    ok(m.Marcus === 12 && m.Isaac === 12 && m.Jeremy === 2 && m.Moy === 3, `teaching assignments ${JSON.stringify(m)}`);
    const si = await q(`select count(*)::int n from session_instructors`);
    ok(si[0].n > 100, `instructors copied onto ${si[0].n} future sessions`);
    // Demo family script
    await c.query(fs.readFileSync(path.join(ROOT, 'supabase/dev/demo_family.sql'), 'utf8').replace('YOUR_TEST_EMAIL_HERE', 'other@example.com'));
    ok((await q(`select count(*)::int n from students s join households h on h.id=s.household_id where h.name like '[DEMO]%'`))[0].n === 2, 'demo family script creates 2 students');

    // anon sees nothing
    await c.query('begin'); await c.query('set local role anon');
    err = null; try { await c.query('select * from students'); } catch (e) { err = e.message; }
    await c.query('rollback');
    ok(err && err.includes('permission denied'), 'signed-out visitors get nothing');

    // Generated session times are Chicago local
    const [tue] = await q(`select to_char(starts_at at time zone 'America/Chicago','Dy HH24:MI') t from class_sessions cs join programs p on p.id=cs.program_id where p.code='boom_baps' and cs.template_id is not null and extract(dow from session_date)=2 limit 1`);
    ok(tue.t === 'Tue 17:15', 'Tuesday Boom Baps generated at 5:15 PM Chicago');
  } finally {
    await c.end();
    await db.stop();
  }
  console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
  process.exit(failures ? 1 : 0);
}
main().catch(async e => { console.error(e); try { await db.stop(); } catch {} process.exit(1); });
