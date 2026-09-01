# Work-order ambiguity report

## Outcome

No product code or deployment action was taken. The supplied attachment is a
large, multi-wave product plan rather than a bounded implementation work order,
and it conflicts with the workspace's existing continuation handoff.

## Evidence

Command run:

```text
git status --short --branch
```

Output:

```text
## signup-ui-and-gatsby-fixes
```

The workspace is clean and currently on `signup-ui-and-gatsby-fixes`.

`HANDOFF.md` explicitly directs the next session to continue **Wave 3B**:
cache `listOpportunities()` and `leaderboard()` using `unstable_cache`, then
work through its separate Waves 4--6. It also says those changes are committed
to a differently named branch, `gatsby-cleanup-auth-fixes`.

The newly attached `plan.md` instead requests a new, much broader system:

- Add event, series, recurrence, migration, and transactional Supabase models.
- Replace the organizer and group student/admin views by parent event.
- Add dashboard/login/Triage polish, a 200-user staging load harness, PR
  review, database migration, deployment, and authenticated production checks.

Neither document identifies which one supersedes the other, what bounded slice
should be implemented now, or whether database migration/deployment authority
is granted for this run. Starting either could make the branch diverge from the
other plan or cause unrelated, high-risk changes.

## Required direction

Provide one explicit next slice, for example: (1) Wave 3B from `HANDOFF.md`,
or (2) a named first vertical slice from the attached Gatsby planner plan such
as the data model and mock parity only. State whether Supabase migration and
production deployment are in scope for that slice.

---

# 2026-09-01 — Gatsby Opportunities: parent events, recurring shifts, bonus hours

Answers the "required direction" question above: the attached planner plan
(`aespa.md`) was taken as authoritative and executed in full, except for the
ship steps. `HANDOFF.md`'s Wave 3B/4A/4B items belonged to the superseded plan
and were not attempted.

## Outcome in plain language

An event and a thing-you-sign-up-for used to be the same database row. That is
why recurring events could not exist — repeating one meant duplicating the whole
plan, and "edit the event" and "edit Tuesday" were the same write. They are now
separate: an event owns an optional repeat rule, which generates dated shifts,
and a student signs up for one shift.

Mr. Pham can create, repeat, edit, copy and publish event shifts through a
three-step planner. Students see dates grouped under their event and join one at
a time. Bonus hours are additive and clearly labelled. The dashboard, login and
triage polish landed.

**Not done, and deliberately: nothing was pushed, merged, migrated or deployed.**
Those need a human decision. `HANDOFF.md` carries the full runbook.

## Status

| | |
|---|---|
| Branch | `signup-ui-and-gatsby-fixes` (local only, not pushed) |
| PR | none — not opened |
| Migration | `0013` and `0014` written, **not applied** |
| Production | untouched, not deployed, not verified |

## Shipped

Planner (Details → Shifts & dates → Review & publish, lazily loaded); recurrence
engine supporting manual dates, daily, weekly and monthly with a required end
date and one-school-year cap; copy-to-new-date; three series edit scopes; bonus
hours; event-grouped student board with occurrence-level signup; dashboard,
login and Gestures polish; additive Gatsby API extensions.

## Deferred

Invitations, reminder emails, themes, payments, reports and group pages — all
out of scope by decision. "On the side of the dashboard" was never actionable
and remains untouched. Known P2s are itemised in `HANDOFF.md`.

## Receipts

```
node --test "tests/*.test.mjs"   44 tests, 43 pass, 0 fail, 1 todo
npx tsc --noEmit                 clean
npx eslint src/ scripts/ tests/  clean
npm run build                    exit 0
git diff --check                 clean
```

The single `todo` is a documented low-severity defect (a shift scheduled inside
the one hour that does not exist on spring-forward night resolves backward), not
a flake.

Browser-verified end to end: a weekly Tue→Tue schedule previewed "This creates 5
shifts" and saved exactly those five, with matching dates and credit. No
horizontal overflow at 375px on any surface. No console errors.

## Data preservation

Migration 0013 renames, retypes and drops nothing. Every existing opportunity id
— the thing signups, hours entries, student links and audit rows all point at —
is untouched. Each legacy opportunity becomes its own single-shift parent event,
reusing its own id as the event id, which makes the backfill two independent
statements with no lookup table and no way to mis-pair a row. The migration
counts unparented rows and refuses to apply its NOT NULL constraint if any
remain. Re-running it is a no-op.

Earned hours survive an event deletion: the cascade stops at `hours_entries`,
where both foreign keys are `on delete set null`.

**No database was contacted at any point in this run.**

## Bugs caught that the lanes could not catch alone

- A weekly schedule silently dropped its first date whenever it started on a
  selected weekday — "every Tuesday starting this Tuesday" lost the first
  Tuesday. Preview and save shared the function, so they agreed while both were
  wrong.
- Copying an event stored a repeat rule that contradicted its own dates ("every
  Tuesday" beside four Thursday shifts). A later "edit all" would have moved a
  live event onto dates nobody signed up for.
- Confirming attendance could double-award hours; the existing guard threw an
  error on the exact duplicate case it existed to catch. Migration 0014 makes it
  impossible at the database level.
- Supabase could reopen a cancelled date with its roster attached, because it
  closed the shift without detaching it from the rule.

The first two and the fourth were found by comparing the two backends against
each other, not by either backend's own tests.

## UNKNOWN

- **No load-test evidence exists.** The harness is written but was not run: no
  staging target, no credentials. The plan's 200-user acceptance criterion is
  **unmet, not passed.** No latency numbers were estimated or invented.
- The Supabase implementation is unexecuted code, verified only by static
  reasoning and by parity against the mock.
- `createEventPlan` on Supabase is compensation, not a transaction.
