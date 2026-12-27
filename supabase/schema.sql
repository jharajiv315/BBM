-- BBM Attendance shared state.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste -> Run.
--
-- One row holds the whole app state document (same shape the demo keeps in
-- localStorage, minus passwords). RLS is enabled with NO policies, so anon
-- and authenticated browser clients cannot read or write it at all; only the
-- server (service-role key, via /api/bbm) can. Do not add policies.

create table if not exists public.bbm_state (
  id integer primary key check (id = 1),
  data jsonb not null,
  version bigint not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.bbm_state enable row level security;

-- No seed insert needed: the app inserts the initial state (sample
-- employees, settings, holidays; passwords stripped) on first login.
-- To start over completely, delete the row and sign in again:
--   delete from public.bbm_state where id = 1;
