# 0001. Storage hardening for 300 concurrent students

Status: accepted (2026-10-19). Issue #65. Migration `supabase/migrations/0025_storage_hardening.sql`.

## Context

About 300 students may hit the signup and dashboard pages at once (period-start rush). The server is the only database client and always connects as `service_role`; the app never uses the anon key or Supabase Auth sessions. A review of migrations 0001-0024 against the query shapes in `src/lib/data/supabase.ts` found:

- `listSignupsForStudent` (`student_email = ? and state = 'active' order by created_at, id`) only had a single-column `student_email` index.
- `hours_requests` status lists sorted by `created_at` had no matching index.
- Two `on delete set null` foreign keys (`hours_entries.opportunity_id`, `student_messages.signup_id`) had no index, so parent deletes scanned the child table.
- `leaderboard_totals` is owner-privileged and granted to `anon`, so anyone with the public anon key could list every student email and hour total.
- `signups_update_own` let an authenticated user set `attended = true` on their own signup; `signups_insert_own` bypassed capacity logic.
- Read-own policies called `auth.jwt()` per row.

## Decision

One additive, idempotent migration (0025):

1. Indexes: partial `signups (student_email, created_at, id) where state = 'active'`, partial `signups (created_at, id) where state = 'active'`, `hours_requests (status, created_at desc)`, and the two missing FK indexes. Plain `create index if not exists` (migrations run in a transaction, so `concurrently` is unavailable; tables are small, so the lock is brief).
2. Constraint: `opportunities ends_at >= starts_at`, added `not valid` so existing rows are never scanned and the migration cannot fail on legacy data; new writes are checked. Validate later once a count shows no violators.
3. RLS and grants: revoke anon/authenticated on `leaderboard_totals`; drop the self-write policies and revoke write grants on student-facing tables; keep read-own policies, rewritten as `(select auth.jwt() ->> 'email')`; explicitly revoke anon/authenticated on service-only tables; pin `search_path` on `display_name` and `set_updated_at`.

`schema:check` asserts the key statements, and `tests/schema-contract.test.mjs` asserts the file stays additive (no drop table/column, truncate, delete, alter column), every index is `if not exists`, every policy is dropped before recreation, and no public grant on the leaderboard returns.

## Consequences

- No live database was touched. Josh applies 0025 through the normal release path; CI's `schema:types:check` replays it on a disposable local stack.
- A future browser-side Supabase client cannot write signups, hours, or students directly; that must go through server actions or new, narrowly scoped RPCs.
- Not done (deliberately): dropping the now-redundant `signups_opportunity_id_idx` and `signups_student_email_idx` (dropping is destructive and the cost is negligible), validating the 0022 `not valid` account foreign keys (needs an orphan check on real data first), and connection pooling (a Vercel/Supabase setting, not a migration).
