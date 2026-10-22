# 0002. Supabase-enforced integrity: lockdown last, void-never-delete, refuse capacity below confirmed

Status: accepted (2026-10-22). Epic #139. Migrations `0029`-`0039` (number ownership listed on #139). Design: data-structure audit for #139 (sections 2-6).

## Context

About 200 students sign up from phones at the same instant; 1-2 staff mark attendance and adjust hours. Today the rules live in TypeScript: "confirmed" is derived by sorting signups by `created_at` (transaction start time), so a late-committing request can silently bump a student who was already told "You're confirmed"; the signup gate is read-then-write across separate PostgREST calls; lowering capacity in a series edit silently demotes confirmed students; hours entries are deleted on undo; and any server code path can `.from().insert()` past every rule. The app connects only as `service_role`, which bypasses RLS but not table privileges.

## Decision

Every integrity rule lives in Postgres (constraint, trigger, or `SECURITY DEFINER` RPC with pinned `search_path`, execute granted to `service_role` only). App code and the mock mirror the rules only for friendly copy and parity. Errors use SQLSTATE class `GZ` (GZ001-GZ010, plus GZ011 below) mapped to `DataRejection`. Josh's three answers:

1. Lockdown: yes. Once every writer is an RPC, `service_role` becomes SELECT-only on the integrity-critical tables (signups, hours_entries, hours_batches, roster, reset_codes, audit_log, and the counter columns on opportunities). It ships as the last migration, `0039`, alone, because its rollback is a single grant.
2. Hours ledger: void, never delete. Undo, un-tick and batch undo set `voided_at`, `voided_by`, `void_reason`; a guard trigger blocks other updates and all deletes unless `gatsby.purge` is set, which only `permanently_delete_student` does. Totals read one view, `v_student_totals`, that skips voided rows.
3. Capacity below confirmed: refuse. `CHECK (confirmed_count between 0 and capacity)` on a trigger-maintained counter, and staff edits get GZ006 ("N people are confirmed, remove someone first"). No automatic demotion.

## Consequences

- A confirmed spot is a promise the database keeps: `FOR UPDATE` on the shift row serializes a signup burst (about a second for 200 taps) and the CHECK is the last, unbypassable guard.
- Nothing earned disappears without a trace; every hours change has an actor and a reason.
- Migrations are additive and idempotent until 0039, and Josh applies them by hand in order. Each one ships before the app code that calls it. If 0039 is applied while some writer still uses direct table writes, those writes fail, so the 0039 PR has to show that no `.from().insert/update/delete` remains on those tables.
- Staff must remove or move people before shrinking a shift. Series reconciliation must handle GZ006 rather than demote.
- The database guarantees consistency, not identity: it cannot tell that `p_email` is the signed-in student. The server session stays the proof.
- Mock and Supabase must stay in parity per table; backend-contract runs the same scenarios and error codes on both, and pgTAP plus a parallel-connection test prove the guarantees on the local Supabase stack in CI.

## Addendum (#141)

The `GZ` range extends to GZ011: a roster file that is malformed, empty, or has bad rows (migration 0030, `upsert_roster_batch`), mapped to HTTP 422 in `errors.ts`. GZ001-GZ010 are unchanged.
