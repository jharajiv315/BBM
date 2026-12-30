# BBM Attendance

Attendance and employee management system for **Berry Blast Media**, built by **VOYAGER**.

Live: https://bbm-smoky-kappa.vercel.app

## Features

- Location-based check-in (100 m office radius) with admin approval for shoot / work-from-home / off-site work
- Check-in / check-out with daily summary for admins
- Working hours 10:30 AM – 7:30 PM, 180-minute monthly late buffer, 9-hour counted cap
- Leave management: casual, sick, paid and unpaid, with per-employee quotas and admin approval
- Optional festival holidays with admin approval
- Mid-day shoot / off-site slots without losing counted hours
- Employee and role management, multiple super admins
- Manual attendance correction with audit log
- Attendance history, locations, map view and CSV export
- Real logins and shared data across devices via Supabase

## Tech Stack

- Next.js 16 (App Router) + React 19 + TypeScript
- Tailwind CSS 4
- Supabase (Auth + Postgres) for shared backend
- Leaflet for maps
- Deployed on Vercel

## Getting Started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Without Supabase environment variables the app runs in demo mode with local data.

## Environment Variables

For real logins and shared data, set these in Vercel (or `.env.local`):

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
```

See `SUPABASE-SETUP.md` for the full backend setup and `supabase/schema.sql` for the database schema.

## Scripts

- `npm run dev` — start development server
- `npm run build` — production build
- `npm run start` — start production server

---

Made by VOYAGER — Mumbai Digital Innovation Studio. We stay after launch.
