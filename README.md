# Break Free Worldwide — Parent Portal & HQ

The private web app for Break Free Worldwide (Pearland, TX). Families check in with the studio QR code, reserve classes and follow progress. Staff run live rosters and attendance in **HQ**.

- **Stack:** Next.js 16 (App Router, TypeScript, Tailwind CSS 4) · Supabase (Postgres, Auth, Realtime) · Netlify
- **Design reference:** [Phase 1 design direction](https://claude.ai/artifact/3iAqwiPzLtGv27pBLsHMUE) and [interface previews](https://claude.ai/artifact/PHdjuzpSK9NGDWZeWEwSMQ)

## What's in this version

| Area | Status |
| --- | --- |
| Database: all tables, row-level security, check-in / reservation / notice rules, official schedule, placeholder rewards, policy v1 | Done, tested (`npm run test:db`) |
| Sign-in, password reset, invitation acceptance, staying signed in | Done |
| Parent home (family switcher, next class, attendance counts, announcements) | Done |
| QR check-in for one or several students, duplicate-proof | Done |
| Schedule with reserve / cancel (next 2 weeks) | Done |
| Account (family, programs, membership policy, links, sign out) | Done |
| HQ overview and live class roster (staff check-in, overrides with reason, corrections, live updates) | Done |
| Adding families in HQ, CSV import, GoHighLevel sync | Next |
| Announcements, messaging, hold/cancel requests UI, rewards, reports | Later phases |

## One-time setup

### 1. Supabase database
1. Supabase → **SQL Editor** → New query. Paste all of [`supabase/setup_all.sql`](supabase/setup_all.sql) and click **Run**. (It is every file in `supabase/migrations`, in order.)
2. **Authentication → URL Configuration**: set **Site URL** to the Netlify address (e.g. `https://bfww-portal.netlify.app`). Add the same address followed by `/**` under Redirect URLs.
3. **Authentication → Emails → Templates**: paste each file from [`supabase/templates`](supabase/templates) into the matching template (the subject line is in the comment at the top).
4. **Authentication → Emails → SMTP Settings**: custom SMTP with Gmail — host `smtp.gmail.com`, port `465`, username and sender `engage@breakfreeworldwide.com`, sender name `Break Free Worldwide`, password = the Google app password.
5. **Authentication → Rate Limits**: raise "emails sent per hour" to about 150 before sending launch invitations.
6. **Authentication → Sign In / Providers**: turn **off** "Allow new users to sign up". Accounts are created by invitation only.

### 2. Staff accounts
1. **Authentication → Users → Invite user** for each staff email (engage@, roxanne@, moy@, marcus@, isaac@ …@breakfreeworldwide.com).
2. Run [`supabase/staff_setup.sql`](supabase/staff_setup.sql) in the SQL Editor. It sets roles (Jeremy = Owner) and who teaches which classes.

### 3. Netlify
1. **Add new site → Import from GitHub** → choose this repository. Build settings come from `netlify.toml`.
2. **Site configuration → Environment variables**, add (values from Supabase → Project Settings → API):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (keep private)
   - `NEXT_PUBLIC_SITE_URL` (the Netlify address)
3. Redeploy.

### 4. Studio QR code
The QR code points to `https://<site>/checkin?studio=<token>`. The token is in HQ settings (coming next) or via SQL:
`select value from app_settings where key = 'studio_checkin_token';`
It contains no student information. Change the token any time to retire an old printed code.

### Testing with a demo family (development only)
Invite your own test email, then run [`supabase/dev/demo_family.sql`](supabase/dev/demo_family.sql) with that email filled in. Delete demo data before launch (cleanup block at the bottom of that file).

## Development

```bash
npm install
cp .env.example .env.local   # fill in values
npm run dev                  # http://localhost:3000
npm run typecheck && npm run lint
npm run test:db              # runs all migrations on a throwaway Postgres and checks the rules
npm run db:bundle            # regenerate supabase/setup_all.sql after changing migrations
```

## How the important rules are enforced

- **Every family write goes through a database function** (`check_in`, `reserve`, `cancel_reservation`, `submit_enrollment_request`) that re-checks access, eligibility and capacity in one transaction. Parents cannot insert rows directly.
- **No duplicate attendance:** a unique index allows one checked-in record per student per class. A retry after a dropped connection returns the original record.
- **Success means saved:** the check-in confirmation only appears after the database returns each record.
- **Times:** stored in UTC, all studio logic and display in America/Chicago.
- **Check-in window:** opens 30 minutes before class, stays open until class ends. Reserved students who never check in become no-shows when class ends (pg_cron, every 15 min).
- **Eligibility:** staff assign programs; Intermediate and Champions can't both be assigned; Hip-Hop open to active students 8+; Adults 18+.
- **Capacity:** 25 per class by default; reserved seats count; staff overrides need a reason and are written to `audit_log`.
- **Notice:** every membership bills on the 1st; days of notice = next 1st − submission date (Chicago); 14+ meets the policy.
- **Privacy:** row-level security on every table; instructors see only students connected to their classes; the studio token and staff notes are never readable by families.
