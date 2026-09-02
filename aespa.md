# AESPA Orchestrator Plan — Gatsby Opportunities

## Mission and terminal condition

Ship the signup.com-inspired Gatsby Opportunities planner, the requested dashboard/login/Triage polish, and production verification without turning the run into an open-ended redesign.

The run is complete only when:

- The parent-event → independently sign-up-able shift model is migrated without losing existing opportunities, signups, attendance, or hours.
- Mr. Pham can create, repeat, edit, and copy event shifts through a Gatsby-native planner.
- Students sign up for one dated occurrence at a time and see bonus-hour incentives clearly.
- The dashboard uses full names, Recent Changes is cleaned up, the login logo is enlarged, and the Gestures card is dismissible.
- Focused lint, typecheck, build, functional tests, browser QA, and the bounded 200-user staging load test pass.
- The PR is reviewed, merged to `main`, the Supabase migration is applied, production is deployed, and anonymous plus authenticated canaries pass.

If production credentials, a safe staging Supabase target, or migration authority are unavailable, stop at the exact boundary and write an honest blocked handoff. Do not substitute a production load test or claim deployment.

## Operating contract

### Orchestrator rules

- Maximum concurrency is three subagents plus the orchestrator. Never launch a fourth subagent.
- Orchestrator-spawned subagents share this workspace. They do not create branches, commit, stage, merge, deploy, or edit another lane's files.
- The orchestrator owns wave transitions, shared contracts, integration edits, commits, PR actions, migrations, deployment, and the final report.
- Before every wave: run `git status --short`, record pre-existing changes, and confirm the next lanes do not overlap. `codex-report.md` is already modified at plan-writing time; preserve it and never overwrite it.
- Each subagent gets one bounded work order containing objective, may-touch paths, must-not-touch paths, verification commands, command ceiling, and report path.
- Each subagent writes a short report to `.context/aespa/<wave>-<lane>.md`, including actual command output. Chat summaries stay under ten lines.
- Subagents do not fix out-of-scope findings. They report them with `file:line`, severity, and a recommended owner.
- If a lane reaches its command ceiling, it stops and reports partial status. No speculative recon and no broad test sweep.
- At every gate, the orchestrator reviews `git diff`, routes corrections back to the owning lane, and runs the cheapest sufficient integration checks.

### Frozen product decisions

- Adapt signup.com's progressive organizer workflow; do not visually clone it.
- Release scope is planner, recurring shifts, student signup, attendance, and the listed Gatsby fixes. Invitations, reminder email, themes, payments, reports, and group pages are out of scope.
- One event owns independently sign-up-able shifts. Existing `AsbTask` Kanban records remain a separate internal concept.
- Students sign up one occurrence at a time.
- Recurrence supports manual dates, daily, weekly, and monthly schedules, with a required end date and a one-school-year maximum.
- Series edits offer: this occurrence, this and future, or all occurrences.
- Default location is `Room 803`; default duration and base credit are two hours.
- Bonus hours are an explicit additive amount shown with a gold star.
- Timezone is `America/Los_Angeles`.
- Copying preserves event/shift structure and relative timing but never participants, attendance, or earned hours.
- The incomplete phrase “On the side of the dashboard” is not actionable and remains out of scope.

### Shared data contract

Wave 1 freezes this contract before parallel implementation:

- `OpportunityEvent`: id, name, welcome message, category, default location, color, organizer/audit metadata.
- Existing `Opportunity` becomes a dated shift occurrence and gains `eventId`, optional `seriesId`, and `bonusHours`. Its current ID remains the signup target.
- `OpportunitySeries`: event ID, shift template, and a Zod-validated schedule union:
  - `{ kind: "dates", dates[] }`
  - `{ kind: "daily", interval, startsOn, endsOn }`
  - `{ kind: "weekly", interval, weekdays[], startsOn, endsOn }`
  - `{ kind: "monthly", interval, mode, startsOn, endsOn, day-or-ordinal fields }`
- Existing opportunity rows are backfilled one-to-one into parent events. Existing IDs and foreign keys do not change; `bonusHours` backfills to zero.
- Attendance awards `hoursValue + bonusHours` and records base/bonus/total in the audit detail.
- Existing flattened opportunity and signup APIs remain compatible. New fields are additive, and `opportunityId` continues to mean a dated occurrence.

## Wave map

| Wave | Execution | Purpose | Exit gate |
|---|---|---|---|
| 0 | Orchestrator only | Preflight and baseline | Clean ownership map and reproducible baseline |
| 1 | One subagent | Freeze schema, types, recurrence semantics | Contract review and migration dry review |
| 2 | Three parallel lanes | Mock, Supabase, and Gatsby API implementations | Typecheck plus data/API tests |
| 3 | Three parallel lanes | Admin planner, student signup UI, and polish fixes | Build plus responsive smoke pass |
| 4 | Two parallel lanes | Automated coverage and performance harness | Full local verification |
| 5 | Three read-only reviewers, then sequential corrections | Adversarial backend, UX, and ops review | No unresolved P0/P1 findings |
| 6 | Orchestrator only | PR, migration, deploy, production canary | Production evidence and final report |

## Wave 0 — Preflight and baseline

**Owner:** Orchestrator  
**Budget:** 12 shell/browser commands maximum  
**Writes:** None except `.context/aespa/preflight.md`

1. Confirm cwd, branch, `origin/main`, `CONDUCTOR_IS_LOCAL`, and all dirty files.
2. Re-read `AGENTS.md`, `HANDOFF.md`, `.context/todos.md`, and the relevant existing report. Do not re-scan unrelated subsystems.
3. Install exact dependencies with the lockfile if `node_modules` is absent, without changing tracked manifests.
4. Before code changes, read the relevant Next 16 guides under `node_modules/next/dist/docs/` for Server Actions, caching/revalidation, route handlers, and App Router forms.
5. Run the existing auth redirect test, focused baseline typecheck/build if dependencies permit, and record current failures without fixing them.
6. Inspect production read-only to confirm the stale deployment symptoms: Slides button, staff landing behavior, dashboard layout, login logo, and Triage card.
7. Write the ownership table and exact baseline receipts to `.context/aespa/preflight.md`.

**Stop conditions:** wrong repository, unexpected branch divergence, overlapping active edits in planned paths, or dependencies cannot be installed without changing tracked manifests.

## Wave 1 — Foundation contract

Launch one subagent only. No parallel code starts until this is reviewed.

### Lane Karina — schema and recurrence foundation

**Budget:** 24 shell commands maximum  
**May touch:**

- `src/lib/types.ts`
- `src/lib/data/index.ts`
- New files under `src/lib/opportunities/`
- `supabase/migrations/0013_opportunity_events_and_series.sql`
- Focused recurrence tests only if needed to prove the pure schedule expander

**Must not touch:** mock/Supabase implementations, admin UI, student UI, Gatsby routes, package manifests, reports, git state.

**Work order:**

1. Add the frozen event, series, schedule, and occurrence types.
2. Implement a pure schedule expander with deterministic ordering, deduplication, Los Angeles date handling, required end dates, and the one-school-year cap.
3. Add DataAPI signatures for listing/getting event plans, atomic plan creation, event copy, and scoped series edits. Preserve existing methods.
4. Write migration 0013:
   - Create `opportunity_events` and `opportunity_series`.
   - Add `event_id`, `series_id`, and `bonus_hours` to `opportunities`.
   - Backfill one parent event per existing opportunity and set `bonus_hours = 0`.
   - Add foreign keys, checks, and indexes for event, series, and start-time reads.
   - Do not rename/drop current IDs or signup foreign keys.
5. Report the exact public contract, migration invariants, and unresolved compile errors expected until Wave 2.

**Gate:** Orchestrator reviews the migration line by line, confirms backfill safety and backward compatibility, then freezes these interfaces. Any contract change after this gate requires pausing all affected lanes.

## Wave 2 — Data and API implementation

Launch all three lanes together after Wave 1 is frozen.

### Lane Karina — mock backend and domain behavior

**Budget:** 20 shell commands maximum  
**May touch:** `src/lib/data/mock.ts` and mock-specific tests.  
**Objective:** Implement parent events, recurrence expansion, atomic in-memory plan creation, copy-with-date-offset, scoped series edits, bonus-hour attendance, and audit output. Preserve synchronous duplicate-signup protection.

### Lane Winter — Supabase backend

**Budget:** 22 shell commands maximum  
**May touch:** `src/lib/data/supabase.ts` only.  
**Objective:** Mirror mock behavior using bounded bulk queries. Use an atomic database operation for parent/series/occurrence creation and series changes; do not introduce read-then-write capacity races or per-occurrence query loops.

### Lane Ningning — Gatsby API compatibility

**Budget:** 20 shell commands maximum  
**May touch:** `src/app/api/gatsby/**` and `docs/gatsby-integration.md`.  
**Objective:** Add event-plan, copy-event, and scoped-series actions; extend read responses additively; keep legacy `create_event` working by creating one event with one shift. Maintain bearer authentication and shared handler reuse.

### Wave 2 gate

The orchestrator waits for all three reports, then:

1. Reviews each diff for scope leaks and mock/Supabase parity.
2. Resolves shared-contract integration only after lane owners finish.
3. Runs focused data/API tests, `npx tsc --noEmit`, focused ESLint, and `git diff --check`.
4. Rejects the wave if existing IDs change, old API payloads break, a series can exceed one school year, or attendance can double-award bonus hours.

## Wave 3 — Product UI

Launch three non-overlapping lanes after Wave 2 passes.

### Lane Karina — admin organizer and calendar

**Budget:** 24 shell commands maximum  
**May touch:**

- `src/app/admin/actions.ts`
- `src/app/admin/opportunities/page.tsx`
- `src/app/admin/calendar/page.tsx`
- `src/components/admin/new-opportunity-dialog.tsx`
- `src/components/admin/opportunities-grid.tsx`
- `src/components/admin/month-calendar.tsx`
- New planner components under `src/components/admin/opportunity-planner/`

**Objective:** Replace the single dialog with `Details → Shifts & dates → Review & publish`; reuse the existing React DayPicker-based calendar for multi-date and recurrence selection; implement two-hour/Room 803 defaults, preview/save-draft, chronological subtask timeline, copy with a new first date, and all three series edit scopes.

### Lane Winter — student event and shift experience

**Budget:** 22 shell commands maximum  
**May touch:**

- `src/app/(site)/page.tsx`
- `src/app/(site)/o/[id]/page.tsx`
- `src/app/(site)/me/**`
- `src/components/cards/**`
- `src/components/student/**`

**Objective:** Group the board by parent event, list dated shifts on the detail page, keep occurrence-level signup/waitlist behavior, and show the gold-star `+X bonus hours` treatment on cards, signup controls, confirmations, and My Hours. Public leaderboard privacy remains unchanged.

### Lane Ningning — dashboard, login, and Triage polish

**Budget:** 20 shell commands maximum  
**May touch:**

- `src/app/admin/page.tsx`
- `src/app/admin/triage/page.tsx`
- New Gestures client component
- `src/app/login/layout.tsx`
- `src/app/login/page.tsx`
- `src/components/shell/brand.tsx` only if sizing cannot stay at the call site
- Focused auth redirect tests

**Objective:**

- Put Recent Changes full-width below compact Top Contributors/Coming Up cards, with stable badge/detail/time alignment.
- Use private roster summaries for canonical full names in admin Top Contributors and replace recognized emails in Recent Changes; do not change public initials.
- Preserve the already-landed Slides-button removal and cookie-derived staff role behavior.
- Center and enlarge the Gatsby wordmark in the auth block and remove redundant title text.
- Add an accessible, persistent dismiss control to Gestures plus a compact restore control.

### Wave 3 gate

The orchestrator runs focused lint, typecheck, build, and a desktop/mobile browser smoke pass. Fail the gate for horizontal overflow, inaccessible date selection, accidental whole-series student signup, missing bonus totals, or any staff-to-student redirect regression.

## Wave 4 — Tests and performance

Run two lanes in parallel on the integrated tree.

### Lane Karina — automated behavior coverage

**Budget:** 20 shell commands maximum  
**May touch:** `tests/**` and test-only fixtures.  
**Must not repair product code.**

Cover recurrence expansion, DST boundaries, monthly rules, deduplication, one-year limits, copy offsets, edit scopes, capacity guards, backfill assumptions, bonus-hour award idempotence, legacy API compatibility, staff redirects, and mock/Supabase contract parity. Report product defects rather than crossing scopes.

### Lane Winter — query and load harness

**Budget:** 20 shell commands maximum  
**May touch:** `scripts/load-test.mjs`, `package.json` scripts only if needed, `src/lib/data/public-cache.ts`, performance-specific indexes in migration 0013, and narrowly necessary Supabase query code.  
**Objective:** Ensure parent/occurrence/count reads are bulk queries, preserve ten-second public caching with immediate mutation invalidation, lazy-load the heavy planner, and add a dependency-free configurable load harness.

The staging load scenario must:

- Validate the target is explicitly non-production before writing.
- Create one disposable open occurrence with capacity 100.
- Send 200 concurrent unique-student signups.
- Require 200 successful responses, exactly 100 confirmed and 100 waitlisted, zero duplicate active signups, and zero 5xx responses.
- Record p50/p95/p99. Acceptance is cached-read p95 under one second and signup/write p95 under five seconds.
- Clean up only its exact generated fixture after resolving and validating its ID; never use broad deletion.

### Wave 4 gate

Orchestrator runs the named test suite, focused ESLint, `npx tsc --noEmit`, `npm run build`, `git diff --check`, and the safe staging load test if credentials exist. Missing staging authority is a declared blocker for the load-test acceptance criterion, not permission to test production.

## Wave 5 — Read-only review and correction loop

Freeze product edits and launch three read-only reviewers. Each gets 12 commands maximum and writes only its `.context/aespa/` report.

### Reviewer Karina — data integrity and migration

Audit backfill safety, foreign keys, atomicity, recurrence split semantics, bonus-hour idempotence, capacity/waitlist correctness, audit preservation, and legacy API compatibility.

### Reviewer Winter — performance, auth, and operations

Audit query counts, cache invalidation, 200-user evidence, secret handling, staff role derivation from saved cookies, deployment order, and rollback feasibility.

### Reviewer Ningning — browser UX and accessibility

Test the organizer, recurrence overlay, copy flow, event/shift student signup, bonus affordance, dashboard names/layout, login logo, and Gestures dismiss/restore at desktop and mobile widths. Capture screenshots and console errors; do not edit.

### Correction protocol

1. Orchestrator consolidates findings into P0/P1/P2.
2. P0/P1 findings return sequentially to the original owning lane with a maximum 12-command correction budget.
3. Re-run only the checks invalidated by the correction, followed by typecheck/build.
4. P2 recommendations go in the final report and do not expand this release.
5. Continue until no P0/P1 remains or the same blocker recurs three times; then stop with exact evidence.

## Wave 6 — Ship and production verification

**Owner:** Orchestrator only  
**Budget:** 30 shell/browser commands maximum

1. Recheck `git status`, ownership, and `git diff origin/main...HEAD`; preserve the pre-existing `codex-report.md` content.
2. Run the final named verification matrix and paste actual outputs into a new dated section of `codex-report.md`.
3. Update `HANDOFF.md` with migration order, environment requirements, load-test receipts, rollback notes, and any honest unknowns.
4. Stage only owned files, create logical commits, push the current branch without renaming it, and open a PR against `main`.
5. Review the PR diff and checks. Do not merge with unresolved P0/P1 findings.
6. Apply migration 0013 through the project's documented Supabase process before deploying code that requires the new schema. Capture the exact migration receipt without exposing secrets.
7. Merge and deploy through the configured production path.
8. Verify the stable production domain:
   - Anonymous opportunity board and event/shift detail return HTTP 200.
   - Mr. Pham with an existing cookie lands in `/admin`, never the student shell.
   - No Slides button appears.
   - Full admin names, Recent Changes layout, enlarged login logo, and Gestures dismissal work.
   - Existing opportunities/signups remain present after migration.
   - Browser console has no new errors and responsive pages do not overflow.
9. Do not run the 200-user write load against production. Production gets read canaries and authenticated functional verification only.

## Final report format

Append one concise section to `codex-report.md` containing:

- Outcome in plain language.
- PR, merge commit, migration, and production URL/status.
- Features shipped and explicitly deferred.
- Actual lint/typecheck/build/test/load/browser receipts.
- Data-preservation evidence for existing opportunities and signups.
- Any blocker or `UNKNOWN` stated plainly.

Then stop. Do not begin invitations, reminders, themes, payments, reporting, or the unfinished dashboard-side request.
