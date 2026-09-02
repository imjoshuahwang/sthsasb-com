# Handoff — Gatsby Opportunities: recurring events, dated shifts, bonus hours

## What was the goal

Split the event Mr. Pham plans from the thing a student signs up for, so
recurring events become possible; add an organizer planner, bonus hours, and
the requested dashboard/login/triage polish. Full plan: `aespa.md` (committed).

## What is DONE and verified

**PR #12 is open, rebased onto main, and MERGEABLE/CLEAN.**
https://github.com/imjoshuahwang/sthsasb-com/pull/12
Branch `signup-ui-and-gatsby-fixes`, 12 commits, 57 files, +7641 / -1115.

Evidence, re-run after the rebase:

```
node --test "tests/*.test.mjs"   46 tests, 45 pass, 0 fail, 1 todo
npx tsc --noEmit                 clean
npx eslint src/ tests/ scripts/  clean
npm run build                    exit 0
git diff --check                 clean
gh pr view 12                    mergeable=MERGEABLE  state=CLEAN
```

Shipped: event/shift split with recurrence (manual dates, daily, weekly,
monthly; required end date capped at one school year); three-step planner
(Details → Shifts & dates → Review & publish, lazily loaded); copy-to-new-date;
series edits at three scopes; additive bonus hours; event-grouped student board
with occurrence-level signup; dashboard/login/triage polish; additive Gatsby
API actions; migrations 0013/0014/0015; 46 tests (was 2).

Browser-verified end to end: a weekly Tue→Tue schedule previewed "This creates
5 shifts" and saved exactly those five, matching dates and credit.

Measured locally against the **in-memory** backend (production build):
200 simultaneous signups on one 10-spot shift → all 200 answered, exactly 10
confirmed / 190 waitlisted, zero 5xx, whole burst 168ms (p95 123ms). Admin
pages p95 12ms idle, 233ms under a 200-student read storm. Board p95 178ms at
50 concurrent. **These measure app logic and compute, NOT Supabase latency.**

## What is IN PROGRESS

Nothing. The rebase is complete, pushed with `--force-with-lease`, and the
working tree is clean. This chat stopped because it hit its context budget,
not mid-task.

## Next steps in order

1. Review and merge PR #12. Nothing is merged or deployed.
2. Follow the deployment runbook below. Migrations are applied BY HAND.
3. ~~The two P2s above~~ — **both fixed** (see "Fixed after the first handoff").
4. Before a real signup rush, run `scripts/load-test.mjs` against a staging
   Supabase copy. It has never been run against a database.

## Commands and file paths

```
npm ci
cp .env.example .env.local     # set DATA_BACKEND=mock, AUTH_SECRET, ADMIN_EMAILS
npm run dev -- --webpack       # Turbopack's font loader is broken here
npm run build                  # run ONCE before trusting tsc
npx tsc --noEmit
node --test "tests/*.test.mjs" # quoted — bare `tests/` does not work
```

Key files: `src/lib/opportunities/schedule.ts` (pure recurrence engine),
`src/lib/data/{index,mock,supabase,public-cache}.ts`,
`src/components/admin/opportunity-planner/`, `supabase/migrations/001[345]_*.sql`.
Per-wave working notes and gate reports: `.context/aespa/` (gitignored).

Admin login for local dev: `imjoshuahwang@gmail.com` / `asb-dev`.

## Fixed after the first handoff (both P2s from next-step 3)

Two commits on the same branch. Gates re-run after them: 58 tests / 0 fail /
1 pre-existing todo, `tsc --noEmit` clean, `eslint` clean, `npm run build`
exit 0, `git diff --check` clean.

**1. `POST /api/gatsby/signup` answered 500 to expected refusals.**
`db.signUp()` refuses a closed, unpublished, finished or deleted shift by
throwing, and every throw looked the same at the HTTP boundary. A 500 tells a
bot to retry forever; the endpoint's own documented contract said 409.
`src/lib/data/errors.ts` adds `DataRejection(status, message)`, thrown by BOTH
backends at the same four points with the same messages, and the route maps it
to its status. Anything that is not a DataRejection is still a 500 — a broken
insert must not be dressed up as a polite refusal.

Verified live against the running dev server, mock backend, on a shift that was
`status: "open"` but already over:

```
before (try/catch removed)  HTTP 500, empty body
after                       HTTP 409 {"error":"That event has already ended."}
unknown id                  HTTP 404 {"error":"opportunity not found"}
happy path                  HTTP 200 slot=confirmed position=1
```

`isDataRejection` duck-types on `name` + `status` rather than using
`instanceof`, because Next builds server and client graphs separately and the
test resolve hook loads a third copy — `instanceof` across two copies of one
class is silently false, which would turn every refusal back into a 500. There
is a test for exactly that.

**2. `/admin/audit` showed raw emails in its Actor column.**
The page now resolves actor emails to full names: one cached roster read covers
every student, and the few actors it cannot know (admins, the Gatsby bot) get
an individual `getAccount` lookup — deduped, and capped at 25 per page so the
tail cannot fan out. An actor nobody can name still renders as its email rather
than a guess. The email stays available as the cell's `title` and as its own
CSV column, because an audit log is where precision matters.

Screenshotted on localhost: "Joshua Hwang", "Mr. Pham" and "Winter Lane" where
the emails used to be, with `gatsby@sthsasb.com` correctly left as-is.

`humanizeAuditDetail`, described as inert in the section below, no longer
exists anywhere in `src/` — it did not survive the rebase. Nothing references
it; the dashboard's detail strings were already written with names.

## Gotchas

- **`npx tsc --noEmit` reports 10 phantom `PageProps`/`LayoutProps` errors** on
  a tree with no `.next/types`. Run `npm run build` once first. Not real.
- **`node --test tests/` silently runs almost nothing** on this Node version.
  Always quote: `node --test "tests/*.test.mjs"`.
- **`server-only` is a Next build-time alias, not an installed package.** The
  test resolve hook stubs it; do not "fix" that by removing the guard from
  `src/lib/data/seed/roster.ts`.
- **The mock store is shared module state across tests in a file.** A test that
  passes only because an earlier test left data behind is not a test — one of
  mine did exactly that and had to be rewritten to build its own fixture.
- **Mock and Supabase must be changed together.** Three real bugs this release
  came from the two backends disagreeing while each was self-consistent, so no
  single-backend test could see them.
- The dev server and a `next start` cannot both hold the same port; Next 16
  refuses a second server in one directory.

## DEPLOYMENT — read this before touching production

### Three migrations are unapplied: `0013`, `0014`, `0015`.

This project applies migrations **by hand in the Supabase SQL editor**. It does not
use `supabase db push` (`docs/data-backend.md`).

### Order no longer matters for 0013 and 0014. Only 0015 is order-sensitive.

The original 0013 promoted `opportunities.event_id` to NOT NULL, and that one line
made the deploy order load-bearing: the code running in production inserts a fixed
list of named columns and `event_id` is not among them, so the constraint left the
old code able to read but unable to create a shift — and reverting the deploy did
not help, because the constraint lives in the database, not the code.

**That has been fixed by splitting the constraint out.** `0013` now leaves the column
nullable, so it is safe to apply at any time against either version of the code, with
no write outage and nothing to undo. `0015` adds the constraint afterwards. This is
the ordinary expand/contract shape: widen the schema, ship the code, then tighten.

### Runbook

1. **Take a backup.** Supabase → Database → Backups, or `pg_dump` of
   `opportunities`, `opportunity_events`, `opportunity_series`, `hours_entries`,
   `signups`. Step 3 deletes rows irreversibly.
2. **Apply `0013_opportunity_events_and_series.sql`.** Paste it whole; it is
   idempotent. No write freeze is needed and no rush to deploy afterwards.
   Verify: `select count(*) from public.opportunities where event_id is null;` → **0**.
   And `select count(*) from public.opportunity_events;` → should equal the
   pre-migration opportunity count.
3. **Preview 0014's deletion before running it:**
   ```sql
   select count(*) from (
     select row_number() over (partition by signup_id order by created_at asc, id asc) rn
     from public.hours_entries where signup_id is not null
   ) t where rn > 1;
   ```
   **0** → 0014 is a pure index add, proceed. **More than 0** → stop and look at those
   rows first. They are real double-awards that changed students' hour totals, and
   somebody should know which students before the evidence is deleted.
4. **Apply `0014_attendance_award_uniqueness.sql`.**
   Verify: `select indexname from pg_indexes where indexname =
   'hours_entries_signup_id_unique_idx';` → one row.
5. **Optionally apply `0011_query_storm_indexes.sql`** if it never ran — check
   `select indexname from pg_indexes where indexname = 'signups_opportunity_id_state_idx';`
   Pure index, no correctness risk, and it accelerates the bulk reads this release leans on.
6. **Deploy the new code.** No deadline pressure — steps 2-5 left production fully
   working on the old code.
7. **Verify after deploy, in this order:** admin opportunities grid loads (proves the
   new tables read); create a throwaway one-off shift (proves the write path); confirm
   attendance on a test signup **twice** — the second must be a graceful "already
   awarded", not a crash; delete the throwaway.
   `GET /api/gatsby/opportunities` with a valid bearer returns 200.
8. **Only once the deploy is confirmed good, apply
   `0015_opportunity_event_id_not_null.sql`.** This is the one order-sensitive step.
   It adopts any rows the old code created in the meantime, then adds the constraint.
   If you are not confident the old code is fully gone, **wait** — nothing depends on
   this constraint. It is a guarantee against future orphans, not something this
   release needs.

### Rollback

Before 0015, rollback is just reverting the deploy — the schema is additive and the
old code ignores it entirely. Nothing else to do.

After 0015, reverting the deploy also needs:

```sql
alter table public.opportunities alter column event_id drop not null;
```

Keep the columns and backfilled events; they cost nothing and make a re-deploy a no-op.

**Never drop `opportunity_events` or `opportunity_series`.** Any event created after
the deploy has real shifts pointing at it via `on delete cascade`, and signups cascade
from shifts — dropping the parent table would delete students' signups. It is the one
genuinely destructive action available here and there is no reason to take it.

`0014` needs no rollback worth taking. The index can be dropped if it ever blocks a
legitimate write, but rows deleted in step 3 are gone — which is why step 3 previews.

---

## Honest unknowns and gaps

- **Read/write load was measured locally against the in-memory backend, not
  Supabase.** 200 simultaneous signups on one 10-spot shift: all 200 answered,
  exactly 10 confirmed and 190 waitlisted, zero 5xx, whole burst in 168ms
  (p95 123ms). Admin pages p95 12ms idle, 233ms while 200 students hammered the
  board on a single process. Those numbers measure this app's logic and compute
  and are genuinely fast; they say NOTHING about Supabase network latency or
  connection-pool behaviour, which remains the real unknown.
- **No load-test evidence against a database exists.** `scripts/load-test.mjs` is written but was NOT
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

- ~~`/admin/audit` shows raw emails in its **Actor** column.~~ **FIXED** — see
  "Fixed after the first handoff" above. (The dashboard's Recent changes panel
  renders only **Detail**, which already contained full names, so it was always
  correct; the audit table was the surface that actually showed emails.)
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
