# BBM Attendance — Supabase backend setup

Without Supabase env vars the app runs exactly as before: demo mode, data in
each browser, demo accounts on the login page. Adding the three env vars
below switches it to backend mode: real Supabase Auth sign-in and one shared
state document, so an employee's request on their phone appears for the admin
on another device (within ~5 seconds, via polling). No UI changes.

## 1. Create the Supabase project

1. Go to https://supabase.com/dashboard and create a new project (any name,
   e.g. `bbm-attendance`). Save the database password somewhere safe.
2. In **Project Settings → API**, copy:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role** key → `SUPABASE_SERVICE_ROLE_KEY` (secret, server only)

## 2. Create the state table

1. Open **SQL Editor → New query**.
2. Paste the contents of `supabase/schema.sql` and click **Run**.
   This creates `public.bbm_state` with row-level security on and no
   policies, so browsers cannot touch it directly; only the app server can.
3. No seed data is needed: the app creates the initial state automatically
   on first login (sample employees/settings/holidays, passwords stripped).

## 3. Create the first super admin login

The seeded super admin employee record uses the email
`junaid@berryblast.demo`. Create a matching Supabase Auth user:

1. **Authentication → Users → Add user → Create new user**.
2. Email: `junaid@berryblast.demo`, set a strong password, and tick
   **Auto Confirm User**.
3. (To use a real email instead: after first login, edit the super admin in
   **Employees**, change the email and set a password — the app updates the
   Supabase Auth user to match. Then sign in with the new email.)

Other seeded employees have no login until the super admin opens
**Employees → Edit**, sets a password and saves; the app then creates their
Supabase Auth user automatically. New employees created in the app get a
login the same way. Deactivating an employee also bans their login.

## 4. Add env vars and redeploy

In Vercel: **Project → Settings → Environment Variables**, add all three
(from `.env.example`), then redeploy. For local testing, copy `.env.example`
to `.env.local` with real values and run `npm run dev`.

## Notes and limits

- Demo accounts and "Reset demo data" are hidden in backend mode.
- Passwords are never stored in the state document; Supabase Auth owns them.
- The whole state is one JSON document with optimistic-concurrency retries.
  That is fine for a small team; if usage grows (many simultaneous writers,
  large history), split it into per-entity tables later.
- To wipe backend data and reseed: run
  `delete from public.bbm_state where id = 1;` in the SQL editor, then sign
  in again. Auth users are unaffected.
- Keep the service-role key secret: anyone holding it has full database
  access. It is only read on the server (`src/lib/server/`).
