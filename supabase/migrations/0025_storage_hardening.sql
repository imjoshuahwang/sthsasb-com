-- Storage hardening for ~300 concurrent students (issue #65, ADR 0001).
--
-- Additive and idempotent: every statement is `if not exists`, `drop ... if
-- exists` + recreate, a guarded `add constraint ... not valid`, or a
-- revoke/grant. No table, column, or row is dropped or rewritten.
--
-- The Next.js server is the only database client and always connects as
-- service_role (src/lib/data/supabase.ts, src/lib/auth/throttle.ts), which
-- has BYPASSRLS. Nothing in the app uses the anon key or Supabase Auth
-- sessions, so anon/authenticated access is pure attack surface: anyone
-- holding the public project URL + anon key can call PostgREST directly.

-- ---------------------------------------------------------------------------
-- 1. Indexes for the hot read paths
--
-- Plain (non-concurrent) builds: migrations run in a transaction, where
-- CREATE INDEX CONCURRENTLY is not allowed. Tables hold hundreds to low
-- thousands of rows, so the brief SHARE lock is milliseconds.
-- ---------------------------------------------------------------------------

-- listSignupsForStudent (every student dashboard load):
--   signups where student_email = $1 and state = 'active'
--   order by created_at, id
-- signups_student_email_idx (student_email) cannot serve the state filter or
-- the sort; this partial index serves the whole query from the index.
create index if not exists signups_student_active_idx
  on public.signups (student_email, created_at, id)
  where state = 'active';

-- fetchActiveSignupRows without an opportunity filter (admin roster/triage):
--   signups where state = 'active' order by created_at, id  (paged)
create index if not exists signups_active_created_idx
  on public.signups (created_at, id)
  where state = 'active';

-- listHoursRequests: hours_requests where status = $1 order by created_at desc
create index if not exists hours_requests_status_created_idx
  on public.hours_requests (status, created_at desc);

-- Unindexed foreign keys. Deleting an opportunity (`on delete set null`) or a
-- signup (`on delete set null`) otherwise sequentially scans the child table
-- while holding row locks.
create index if not exists hours_entries_opportunity_id_idx
  on public.hours_entries (opportunity_id)
  where opportunity_id is not null;

create index if not exists student_messages_signup_id_idx
  on public.student_messages (signup_id)
  where signup_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Constraints
--
-- NOT VALID: enforced for every new insert/update immediately, but existing
-- rows are not scanned, so this cannot fail against data already in prod.
-- The app already rejects end <= start (src/app/admin/actions.ts) and the
-- recurrence builder enforces duration_minutes >= 1, so no valid write path
-- is affected. Validate later with
--   alter table public.opportunities validate constraint opportunities_ends_after_starts_check;
-- after checking `select count(*) from public.opportunities where ends_at < starts_at` is 0.
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'opportunities_ends_after_starts_check'
      and conrelid = 'public.opportunities'::regclass
  ) then
    alter table public.opportunities
      add constraint opportunities_ends_after_starts_check
      check (ends_at >= starts_at) not valid;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. RLS and grants review
-- ---------------------------------------------------------------------------

-- 3a. leaderboard_totals leaked every student's email to anon. The view runs
-- with its owner's privileges (bypassing hours_entries RLS) and 0001 granted
-- select to anon + authenticated, so the public anon key could list all
-- student_email values and hour totals. The app reads standings through
-- service_role, so the public grant is removed.
revoke all on public.leaderboard_totals from public, anon, authenticated;
grant select on public.leaderboard_totals to service_role;

-- 3b. Self-service writes that would let a student award themselves credit.
-- signups_update_own allowed an authenticated user to set `attended = true`
-- (and reinstate an admin-removed signup); signups_insert_own bypassed the
-- capacity/waitlist logic. All writes go through server actions as
-- service_role, so the write policies and grants are removed. Read-own
-- policies stay as a defense-in-depth backstop.
drop policy if exists signups_insert_own on public.signups;
drop policy if exists signups_update_own on public.signups;
revoke insert, update, delete on public.signups from anon, authenticated;

drop policy if exists students_update_own on public.students;
revoke insert, update, delete on public.students from anon, authenticated;

drop policy if exists club_submissions_insert_own on public.club_submissions;
revoke insert, update, delete on public.club_submissions from anon, authenticated;

revoke insert, update, delete on public.hours_entries from anon, authenticated;
revoke insert, update, delete on public.opportunities from anon, authenticated;

-- 3c. Remaining read-own policies: wrap auth.jwt() in a scalar subquery so
-- Postgres evaluates it once per statement (InitPlan) instead of once per
-- row (Supabase performance advisor lint 0003, auth_rls_initplan).
drop policy if exists students_select_own on public.students;
create policy students_select_own on public.students
  for select to authenticated
  using (email = (select auth.jwt() ->> 'email'));

drop policy if exists signups_select_own on public.signups;
create policy signups_select_own on public.signups
  for select to authenticated
  using (student_email = (select auth.jwt() ->> 'email'));

drop policy if exists hours_entries_select_own on public.hours_entries;
create policy hours_entries_select_own on public.hours_entries
  for select to authenticated
  using (student_email = (select auth.jwt() ->> 'email'));

-- 3d. Service-only tables. Hosted Supabase grants anon/authenticated broad
-- default privileges on new public tables; RLS with no policies already
-- denies them, but explicit revokes make the boundary hold even if RLS is
-- ever disabled on one of these tables by mistake.
revoke all on public.accounts, public.announcements, public.audit_log,
  public.hours_requests, public.student_messages, public.triage_decisions,
  public.triage_history, public.triage_snoozes, public.asb_tasks,
  public.asb_messages, public.paperwork_items
  from anon, authenticated;

-- 3e. Pin search_path on the remaining helper functions (Supabase security
-- advisor lint 0011, function_search_path_mutable).
alter function public.display_name(text) set search_path = public, pg_catalog;
alter function public.set_updated_at() set search_path = public, pg_catalog;
