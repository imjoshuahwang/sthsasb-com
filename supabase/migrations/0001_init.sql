-- sthsasb.com — initial schema
-- Mirrors src/lib/types.ts (snake_case columns). Confirmed-vs-waitlist for a
-- signup is NEVER stored: it is derived at read time from active signups for
-- an opportunity ordered by created_at, capped at the opportunity's capacity
-- (see resolve() in src/lib/data/mock.ts — src/lib/data/supabase.ts mirrors
-- the same logic in application code, not SQL, so the two backends can never
-- drift silently).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- Lightweight profile directory, keyed by school email. Upserted whenever a
-- user signs in (mock cookie today; Supabase Auth/Google later). Not a
-- first-class DataAPI type — it exists to give RLS policies and the auth
-- layer a durable place to link a Supabase Auth user id to the email used
-- everywhere else in the schema.
create table if not exists public.students (
  email         text primary key,
  name          text not null,
  auth_user_id  uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists students_auth_user_id_idx on public.students (auth_user_id);

create table if not exists public.opportunities (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  description   text not null default '',
  location      text not null default '',
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  capacity      integer not null check (capacity >= 0),
  hours_value   numeric(6,2) not null default 0 check (hours_value >= 0),
  color         text not null default '#3b5bdb',
  image_url     text,
  status        text not null default 'draft'
                  check (status in ('draft','scheduled','open','closed','archived')),
  publish_at    timestamptz,
  created_by    text not null,
  created_at    timestamptz not null default now()
);

create index if not exists opportunities_status_idx on public.opportunities (status);
create index if not exists opportunities_starts_at_idx on public.opportunities (starts_at);

create table if not exists public.signups (
  id                 uuid primary key default gen_random_uuid(),
  opportunity_id     uuid not null references public.opportunities (id) on delete cascade,
  student_email      text not null,
  student_name       text not null,
  state              text not null default 'active'
                       check (state in ('active','cancelled_self','removed_admin')),
  attended           boolean,
  wants_reminder     boolean not null default false,
  created_at         timestamptz not null default now(),
  state_changed_by   text,
  state_reason       text
);

create index if not exists signups_opportunity_id_idx on public.signups (opportunity_id, created_at);
create index if not exists signups_student_email_idx on public.signups (student_email);
-- Mirrors mock.ts signUp(): an email can only hold one *active* signup per
-- opportunity. Cancelling frees the slot for a fresh signup row.
create unique index if not exists signups_one_active_per_student_idx
  on public.signups (opportunity_id, student_email)
  where (state = 'active');

create table if not exists public.hours_entries (
  id                  uuid primary key default gen_random_uuid(),
  student_email       text not null,
  student_name        text not null,
  signup_id           uuid references public.signups (id) on delete set null,
  opportunity_id      uuid references public.opportunities (id) on delete set null,
  opportunity_title   text,
  hours               numeric(6,2) not null,
  source              text not null check (source in ('attendance','admin_manual','gatsby')),
  note                text,
  created_by          text not null,
  created_at          timestamptz not null default now()
);

create index if not exists hours_entries_student_email_idx on public.hours_entries (student_email, created_at desc);
create index if not exists hours_entries_signup_id_idx on public.hours_entries (signup_id);

create table if not exists public.audit_log (
  id          uuid primary key default gen_random_uuid(),
  actor       text not null,
  action      text not null,
  entity      text not null,
  entity_id   text not null,
  detail      text not null,
  at          timestamptz not null default now()
);

create index if not exists audit_log_at_idx on public.audit_log (at desc);

create table if not exists public.club_submissions (
  id                  uuid primary key default gen_random_uuid(),
  club_name           text not null,
  advisor1            text not null,
  advisor2            text,
  president_name      text not null,
  president_phone     text not null,
  president_email     text not null,
  club_email          text,
  social_handle       text,
  meeting_schedule    text not null,
  meeting_location    text not null,
  submitted_by        text not null,
  school_year         text not null,
  created_at          timestamptz not null default now()
);

create index if not exists club_submissions_school_year_idx on public.club_submissions (school_year);
create index if not exists club_submissions_club_name_idx on public.club_submissions (club_name);

-- keep students.updated_at fresh on upsert
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists students_set_updated_at on public.students;
create trigger students_set_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Leaderboard aggregate — public, but privacy-masked.
-- Mirrors displayName() in src/lib/data/index.ts ("Joshua Hwang" -> "Joshua
-- H."). Owned by the migration role, so it reads hours_entries with owner
-- privileges even though anon has no direct grant on that table below —
-- the standard Supabase pattern for exposing an aggregate without exposing
-- the underlying rows.
-- ---------------------------------------------------------------------------

create or replace function public.display_name(full_name text)
returns text
language sql
immutable
as $$
  select case
    when array_length(regexp_split_to_array(trim(full_name), '\s+'), 1) <= 1
      then trim(full_name)
    else
      (regexp_split_to_array(trim(full_name), '\s+'))[1]
      || ' '
      || upper(left((regexp_split_to_array(trim(full_name), '\s+'))[array_length(regexp_split_to_array(trim(full_name), '\s+'), 1)], 1))
      || '.'
  end;
$$;

create or replace view public.leaderboard_totals as
select
  h.student_email,
  public.display_name(min(h.student_name)) as display_name,
  sum(h.hours)::numeric(8,2) as total_hours
from public.hours_entries h
group by h.student_email;

-- ---------------------------------------------------------------------------
-- service_role privileges
--
-- BYPASSRLS (service_role's role attribute) only skips row-level security
-- policies — it does NOT imply table-level GRANTs. This Supabase image does
-- not auto-grant new tables to service_role by default, so without this the
-- Next.js server (which always connects as service_role — see
-- src/lib/data/supabase.ts) gets "permission denied" on every query before
-- RLS is ever evaluated. Confirmed against a local `supabase start`: this
-- block is load-bearing, not just defense-in-depth.
-- ---------------------------------------------------------------------------

grant all on public.students, public.opportunities, public.signups,
  public.hours_entries, public.audit_log, public.club_submissions
  to service_role;
grant select on public.leaderboard_totals to service_role;

-- ---------------------------------------------------------------------------
-- Row Level Security
--
-- The Next.js server always talks to Supabase with the service role key
-- (src/lib/data/supabase.ts), which carries BYPASSRLS and therefore ignores
-- every policy below. These policies exist as a defense-in-depth backstop
-- for any future direct-from-browser Supabase Auth usage, and to satisfy
-- "anon can read open opportunities + leaderboard" without a server hop.
-- ---------------------------------------------------------------------------

alter table public.students enable row level security;
alter table public.opportunities enable row level security;
alter table public.signups enable row level security;
alter table public.hours_entries enable row level security;
alter table public.audit_log enable row level security;
alter table public.club_submissions enable row level security;

-- students: a signed-in user may read/update only their own row.
grant select, update on public.students to authenticated;

drop policy if exists students_select_own on public.students;
create policy students_select_own on public.students
  for select to authenticated
  using (email = (auth.jwt() ->> 'email'));

drop policy if exists students_update_own on public.students;
create policy students_update_own on public.students
  for update to authenticated
  using (email = (auth.jwt() ->> 'email'))
  with check (email = (auth.jwt() ->> 'email'));

-- opportunities: anon + authenticated can read published listings.
grant select on public.opportunities to anon, authenticated;

drop policy if exists opportunities_select_open on public.opportunities;
create policy opportunities_select_open on public.opportunities
  for select to anon, authenticated
  using (status in ('open','closed'));

-- signups: a signed-in user reads and writes only rows for their own email.
grant select, insert, update on public.signups to authenticated;

drop policy if exists signups_select_own on public.signups;
create policy signups_select_own on public.signups
  for select to authenticated
  using (student_email = (auth.jwt() ->> 'email'));

drop policy if exists signups_insert_own on public.signups;
create policy signups_insert_own on public.signups
  for insert to authenticated
  with check (student_email = (auth.jwt() ->> 'email'));

drop policy if exists signups_update_own on public.signups;
create policy signups_update_own on public.signups
  for update to authenticated
  using (student_email = (auth.jwt() ->> 'email'))
  with check (student_email = (auth.jwt() ->> 'email'));

-- hours_entries: a signed-in user can read only their own earned hours.
-- Writes are admin-only and happen exclusively through the service role.
grant select on public.hours_entries to authenticated;

drop policy if exists hours_entries_select_own on public.hours_entries;
create policy hours_entries_select_own on public.hours_entries
  for select to authenticated
  using (student_email = (auth.jwt() ->> 'email'));

-- club_submissions: any signed-in user may file a submission for
-- themselves; reading the roster back is an admin (service-role) surface.
grant insert on public.club_submissions to authenticated;

drop policy if exists club_submissions_insert_own on public.club_submissions;
create policy club_submissions_insert_own on public.club_submissions
  for insert to authenticated
  with check (submitted_by = (auth.jwt() ->> 'email'));

-- audit_log: no anon/authenticated access — admin dashboard only, via the
-- service role. (No policies needed: RLS with zero policies denies all
-- non-bypassing roles by default.)

-- leaderboard_totals: public aggregate, already privacy-masked by
-- display_name(). Views run with the privileges of their owner, so anon can
-- read this without a grant on the underlying hours_entries table.
grant select on public.leaderboard_totals to anon, authenticated;
