-- 0002 — what the dashboard refactor needs on top of 0001.
--
-- Four additions, all additive and re-runnable:
--   1. opportunities.category  — the tab bucket on the student board.
--   2. students.grade_level    — the ONLY grouping the leaderboard ranks by.
--   3. club_submissions review columns — the triage deck's approve/defer state.
--   4. announcements + triage_decisions — two new tables.
--
-- Nothing here drops or rewrites a column, so it is safe to apply to a
-- database already carrying 0001 data.

-- ---------------------------------------------------------------------------
-- 1. Opportunity category
-- ---------------------------------------------------------------------------

alter table public.opportunities
  add column if not exists category text not null default '';

create index if not exists opportunities_category_idx on public.opportunities (category);

-- ---------------------------------------------------------------------------
-- 2. Grade level
--
-- Nullable on purpose: a student who has never had a grade recorded shows up
-- in the admin-only "no grade on file" list rather than being silently
-- dropped from, or guessed into, a class standing.
-- ---------------------------------------------------------------------------

alter table public.students
  add column if not exists grade_level smallint
    check (grade_level is null or grade_level between 9 and 12);

create index if not exists students_grade_level_idx on public.students (grade_level);

-- ---------------------------------------------------------------------------
-- 3. Club activation review state
-- ---------------------------------------------------------------------------

alter table public.club_submissions
  add column if not exists review_status text not null default 'pending'
    check (review_status in ('pending','approved','deferred'));
alter table public.club_submissions add column if not exists reviewed_by text;
alter table public.club_submissions add column if not exists reviewed_at timestamptz;

create index if not exists club_submissions_review_status_idx
  on public.club_submissions (review_status);

-- ---------------------------------------------------------------------------
-- 4. Announcements + triage decisions
-- ---------------------------------------------------------------------------

create table if not exists public.announcements (
  id            uuid primary key default gen_random_uuid(),
  body          text not null,
  -- Inclusive last day the announcement runs. NULL = until deleted.
  active_until  date,
  created_by    text not null,
  created_at    timestamptz not null default now()
);

create index if not exists announcements_active_until_idx
  on public.announcements (active_until);

-- One row per triage card that has been answered but has no natural home on
-- an existing record. Attendance decisions live on signups.attended and club
-- decisions on club_submissions.review_status; only staffing/delegation cards
-- need this table to stop re-asking.
create table if not exists public.triage_decisions (
  card_id     text primary key,
  decision    text not null check (decision in ('yes','no')),
  actor       text not null,
  decided_at  timestamptz not null default now()
);

-- Same reasoning as 0001's grant block: the Next.js server connects as
-- service_role, and new tables are not auto-granted.
grant all on public.announcements, public.triage_decisions to service_role;

alter table public.announcements enable row level security;
alter table public.triage_decisions enable row level security;

-- Announcements are read-only public copy (they go on the daily slides and
-- the board); triage decisions are admin-only, so it gets no policy at all.
drop policy if exists announcements_read_active on public.announcements;
create policy announcements_read_active on public.announcements
  for select to anon, authenticated
  using (active_until is null or active_until >= current_date);
