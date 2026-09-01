# Handoff — Gatsby Opportunities: parent events, recurring shifts, bonus hours

Branch `signup-ui-and-gatsby-fixes`. Supersedes the previous handoff (that work is
merged and its content is no longer current).

**Status: complete and verified locally. NOT pushed, NOT merged, NOT migrated, NOT
deployed.** Those four steps need a human decision and are described below.

Full working notes, per wave, in `.context/aespa/` (gitignored). The gate notes
(`wave2-gate-notes.md`, `wave3-gate-notes.md`, `wave4-gate-notes.md`,
`wave5-gate-notes.md`) are the useful ones — they record what was verified and how.

---

## What shipped

An **event** now owns **dated shifts**, and students sign up for one shift at a time.
Previously those were the same database row, which is why recurring events could not
exist: repeating one meant duplicating the whole plan, and "edit the event" and "edit
Tuesday" were the same write.

- **Organizer planner** — three steps (Details → Shifts & dates → Review & publish),
  lazily loaded. Manual dates, daily, weekly, monthly (by date or by weekday).
  Required end date, capped at one school year. Preview shows every generated shift
  and its count before anything is written.
- **Recurrence engine** — `src/lib/opportunities/schedule.ts`. Pure, no I/O.
  America/Los_Angeles wall clock: a 3pm shift stays 3pm across both DST changes.
- **Copy an event** to a new first date; structure and relative spacing survive,
  rosters and earned hours never do.
- **Series edits** at three scopes: this occurrence / this and future / all.
- **Bonus hours** — additive on top of base credit, gold star plus a text label.
- **Dashboard, login, triage polish** — compact 2-up panels with full-width Recent
  changes, full names on admin surfaces, one enlarged login wordmark, dismissible
  Gestures card that stays dismissed.
- **Gatsby API** extended additively; every existing call behaves identically.

## Environment

- `npm ci`, then `.env.local` with at minimum `DATA_BACKEND=mock`, an `AUTH_SECRET`,
  and `ADMIN_EMAILS`. `.env.example` is the template — note it still carries the old
  `phamma@esuhsd.org` typo; use `phamm@esuhsd.org`.
- Dev server: **`npm run dev -- --webpack`**. Turbopack's font loader is broken in
  this environment. Production builds are unaffected.
- `npx tsc --noEmit` reports 10 phantom `PageProps`/`LayoutProps` errors on a tree
  with no `.next/types`. **Run `npm run build` once first.** Those are not real.
- Tests: **`node --test "tests/*.test.mjs"`** — quoted. `node --test tests/` does not
  work on this Node version.

## Local verification (all green at handoff)

```
node --test "tests/*.test.mjs"   44 tests, 43 pass, 0 fail, 1 todo
npx tsc --noEmit                 clean
npx eslint src/ scripts/ tests/  clean
npm run build                    exit 0
git diff --check                 clean
```

The one `todo` is a documented low-severity defect, not a flake: a shift scheduled
inside the one hour that does not exist on spring-forward night resolves backward
instead of forward (`src/lib/opportunities/schedule.ts:105`).

The planner was additionally driven end to end in a browser: a weekly Tue→Tue
schedule previewed "This creates 5 shifts" and saved exactly those five shifts with
matching dates and credit.

---

## DEPLOYMENT — read this before touching production

### Two migrations are unapplied: `0013` and `0014`.

This project applies migrations **by hand in the Supabase SQL editor**. It does not
use `supabase db push` (`docs/data-backend.md`).

### Order: MIGRATE FIRST, then deploy immediately. Not the other way round.

**The trap, which was nearly invisible:** `0013` makes `opportunities.event_id` NOT
NULL with no default. The code currently in production inserts thirteen named columns
when creating an opportunity and `event_id` is not one of them. So once `0013` is
applied, the old code can still **read** everything but **cannot create a shift** —
from the admin UI or from Gatsby. And the instinctive recovery, reverting the deploy,
does not fix it.

**The escape hatch — put this in the deploy ticket:**

```sql
alter table public.opportunities alter column event_id drop not null;
```

Deploy-before-migrate is much worse: the new code references the new tables in ~45
places and the entire admin surface fails on its first query. Migrate-first trades a
broad read outage for a narrow write outage.

### Runbook

1. **Take a backup.** Supabase → Database → Backups, or `pg_dump` of
   `opportunities`, `opportunity_events`, `opportunity_series`, `hours_entries`,
   `signups`. Step 4 deletes rows irreversibly.
2. **Tell Mr. Pham not to post a new shift for the next few minutes.** That is the
   only user-visible effect of the whole procedure.
3. **Apply `0013_opportunity_events_and_series.sql`.** Paste it whole; it is
   idempotent and aborts rather than half-converting the table.
   Verify: `select count(*) from public.opportunities where event_id is null;` → **0**.
   And `select count(*) from public.opportunity_events;` → should equal the
   pre-migration opportunity count.
4. **Preview 0014's deletion before running it:**
   ```sql
   select count(*) from (
     select row_number() over (partition by signup_id order by created_at asc, id asc) rn
     from public.hours_entries where signup_id is not null
   ) t where rn > 1;
   ```
   **0** → 0014 is a pure index add, proceed. **More than 0** → stop and look at those
   rows first. They are real double-awards that changed students' hour totals, and
   somebody should know which students before the evidence is deleted.
5. **Apply `0014_attendance_award_uniqueness.sql`.**
   Verify: `select indexname from pg_indexes where indexname =
   'hours_entries_signup_id_unique_idx';` → one row.
6. **Optionally apply `0011_query_storm_indexes.sql`** if it never ran — check
   `select indexname from pg_indexes where indexname = 'signups_opportunity_id_state_idx';`
   Pure index, no correctness risk.
7. **Deploy immediately.** The gap between step 3 and here is the write-outage window.
   Minutes, not hours. **Do not start step 3 unless you are ready to deploy.**
8. **Verify after deploy, in this order:** admin opportunities grid loads (proves the
   new tables read); create a throwaway one-off shift (proves the write path the
   migration window broke); confirm attendance on a test signup **twice** — the second
   must be a graceful "already awarded", not a crash; delete the throwaway.
   `GET /api/gatsby/opportunities` with a valid bearer returns 200.

### Rollback

Reverting the deploy alone is **not** sufficient — you must also run the `drop not
null` above. The new tables and backfilled rows can stay; they cost nothing and make
re-deploying a no-op.

**Never drop `opportunity_events` or `opportunity_series`.** Any event created after
the deploy has real shifts pointing at it via `on delete cascade`, and signups cascade
from shifts — dropping the parent table would delete students' signups. It is the one
genuinely destructive action available here and there is no reason to take it.

`0014` needs no rollback worth taking. The index can be dropped if it ever blocks a
legitimate write, but rows deleted in step 4 are gone — which is why step 4 previews.

---

## Honest unknowns and gaps

- **No load-test evidence exists.** `scripts/load-test.mjs` is written but was NOT
  run: there is no staging Supabase target and no credentials in this environment. The
  plan's "200 concurrent signups, p95 under 5s" acceptance criterion is therefore
  **unmet, not passed**. No latency numbers were estimated or invented anywhere.
  The harness refuses production by default: `sthsasb.com` is hardcoded as production
  and is rejected *even with a matching confirmation token*; any unrecognised host is
  treated as production. Adding a staging host requires a reviewed code change.
- **Nothing was ever run against a real database.** All backend verification is static
  reasoning plus the mock backend. The Supabase implementation is unexecuted code.
- **`createEventPlan` on Supabase is not transactional.** Supabase's client has no
  multi-statement transaction, so it writes in order and deletes the event on failure.
  The window is one or two round trips; the worst case is one shiftless, un-signupable
  event row. A `create_event_plan` plpgsql function would close it properly.
- **Two known mock/Supabase divergences remain** (P2): a schedule passed at
  "occurrence" scope is ignored by Supabase and throws in the mock; and a "this and
  future" edit made on the *first* occurrence deletes and recreates the series on
  Supabase but does not split it in the mock. Neither is reachable from the current UI.

## Known P2s, deliberately not fixed

Not defects introduced here unless noted; recorded so they are not rediscovered.

- `/admin/audit` shows raw emails in its **Actor** column. The dashboard's Recent
  changes panel renders only **Detail**, which already contains full names — so the
  dashboard is correct and the requested fix was satisfied literally, but the surface
  that actually shows emails was outside this release's scope. The
  `humanizeAuditDetail` helper on the dashboard is consequently inert.
- Event colour is stored on both the event and its shifts with no cascading write.
  Must be fixed in **both** backends together or not at all.
- `updateOpportunityAction` cannot move a one-off shift's date or time — affects every
  backfilled legacy event.
- My Hours derives the base/bonus split by **parsing a hand-written note string**. A
  `bonusHours` column on the hours entry would make it solid.
- Planner dialog lacks `aria-modal` / background `inert`; a screen-reader user can
  browse the page behind it. Keyboard focus trapping itself is correct.
- Escape closes the planner but drops focus to the top of the page instead of
  returning it to the "New event" button.
- The OpenAPI spec is hand-mirrored from the action registry with nothing enforcing
  that they stay in sync.
- `.env.example` still has the `phamma@esuhsd.org` typo.
