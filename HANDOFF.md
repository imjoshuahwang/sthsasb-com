# HANDOFF — Gatsby fixes + student deactivation + triage undo

This chat hit its 400K context budget. Everything below is real, verified progress —
nothing here is speculative. Open a fresh chat in this same workspace and say:
**"Read HANDOFF.md and continue."**

## What was the goal

Josh asked for (in order, across the conversation):
1. Merge this branch onto `origin/main` before doing new work (a big PR #12 had
   landed while this workspace was open — see "Conductor lesson" below).
2. A punch list of 7 small UI/UX bugs across the Gatsby ASB site.
3. Two bigger features: **student account deactivation** (with a password-gated
   hard-delete and password-gated undo) and **triage decision undo/history**
   (undo one card, undo a whole "deck" session, and a timeline of today's
   decisions you can revert to any point in, or revert one specific entry from).
4. Push everything through a PR to GitHub once built.

## What is DONE and verified (with evidence — typecheck, lint, build, tests, and
live browser clicks, not just "should work")

All of this is uncommitted in the working tree right now (`git status --short`
shows every file below as modified or new). **Nothing has been committed yet.**

- **Merged `origin/main`** into this branch — clean, no conflicts. This branch
  now includes PR #12's event/shift/planner rewrite.
- **Modal clipping fix** — `planner-dialog.tsx` and `edit-shift-dialog.tsx`: the
  scroll-gutter padding was too tight (4px) to contain a 3px focus ring, causing
  visible clipping on right-edge fields and color swatches. Widened to 8px,
  changed `overflow-x-hidden` to `overflow-x-visible` (computes to `auto` next
  to `overflow-y-auto`). **Verified in browser** — ring renders with room to spare.
- **Admin logo size mismatch** — `sidebar.tsx`: admin sidebar's `GatsbyWordmark`
  had no size class, rendering at its raw ~300px asset size vs. the student
  sidebar's `h-14`. Fixed. **Verified in browser** — both now match.
- **Scroll white-flash on overscroll** — `globals.css`: `<html>` had no
  background-color, so rubber-band overscroll revealed default browser white
  instead of the dark theme. Added `bg-background` to the `html` selector.
  Not visually re-verified after the fix (low-risk CSS-only change).
- **ASB period trimmed to 5/6** — `register-wizard.tsx`: removed "Period 4"
  from the sign-up dropdown. **Verified in browser** — dropdown now shows only
  Period 5 / Period 6.
- **Student ID as 8 boxes** — new component `src/components/ui/student-id-input.tsx`
  (no new npm dependency — a plain controlled 8-input component with
  auto-advance, backspace-back, and paste support). Wired into
  `register-wizard.tsx`. **Verified in browser** — typing "84012345" fills box
  by box, backspace steps back correctly.
- **Grade field** — confirmed already fine, no change made.
- **Student deactivate / delete / restore, password-gated** — fully built and
  **verified end-to-end live in the browser**:
  - New `AccountStatus` type (`"active" | "deactivated" | "deleted"`) added to
    `Account` and `StudentSummary` in `src/lib/types.ts`.
  - `db.setAccountStatus()` added to the `DataAPI` interface
    (`src/lib/data/index.ts`) and implemented in both `mock.ts` and `supabase.ts`.
  - New actions file `src/app/admin/students/actions.ts`:
    `deactivateStudentAction` (admin-only, **no password** — lean, since it's
    instantly reversible), `deleteStudentAction` (admin-only, **requires the
    acting admin's own password** — soft-delete, not a row purge, specifically
    so it's undoable), `restoreStudentAction` (admin-only, **requires
    password**, undoes either deactivate or delete).
  - New UI `src/components/admin/student-status-card.tsx`, wired into
    `src/app/admin/students/[email]/page.tsx`.
  - Login gate added in `src/app/login/actions.ts` — a deactivated/deleted
    account gets "This account has been deactivated. Contact ASB staff."
    after the password check (not before — no enumeration risk since they
    already proved the credentials).
  - Roster list (`student-directory.tsx`, `page.tsx`) shows a "Deactivated"/
    "Deleted" badge next to affected students.
  - **Live-tested the full cycle**: registered a real test account →
    deactivated it (single click, no password) → confirmed login is blocked
    with the exact message → tried restoring with the **wrong** password
    (correctly rejected, "Incorrect password.") → restored with the
    **correct** password (succeeded, account active again, login works).
  - Migration: `supabase/migrations/0016_account_status_and_triage_history.sql`
    adds `accounts.status` (default `'active'`) — additive, safe to run anytime.
- **Triage decision undo/history** — fully built and **verified live in the
  browser** (toast Undo action, "Undo this deck" link, and the "Today's
  decisions" timeline panel all rendered and worked on the first real swipe):
  - New `TriageHistoryEntry` type in `src/lib/types.ts`.
  - `db.resolveTriageCard()` extended (additively — existing callers unaffected)
    to accept an optional `sessionId` and return a `historyId` on success.
  - New `db.listTriageHistory()`, `db.undoTriageDecision()`,
    `db.undoTriageFrom()` added to `DataAPI` and implemented in **both**
    `mock.ts` and `supabase.ts`, with matching revert logic per card kind
    (attendance, hours_request, staffing, clubs_batch, snooze). Each revert
    checks the underlying record hasn't moved on since (e.g. someone else
    already re-reviewed it) and refuses rather than silently clobbering —
    this was the main "edge case" Josh asked me to think through.
  - `undoTriageFrom` reverts one entry **and everything not-yet-reverted after
    it in time** — this single primitive covers both "undo the deck I just
    did" (pass that deck's oldest entry) and "roll the day back to this point"
    (pass any entry).
  - New server actions in `src/app/admin/actions.ts`:
    `listTriageHistoryAction`, `undoTriageDecisionAction`, `undoTriageFromAction`.
  - `src/components/admin/triage-deck.tsx`: mints a session id lazily inside
    event handlers (never during render — had to fix two React Compiler lint
    errors about impure calls / setState in effects along the way), shows an
    "Undo" action on every decision's toast, and an "Undo this deck" link once
    a session has at least one decision.
  - New `src/components/admin/triage-history-panel.tsx`: collapsible "Today's
    decisions" list grouped by deck session, each row with "Revert" and
    "Revert from here" buttons. Wired into `src/app/admin/triage/page.tsx`.
  - Migration (same file as above) adds the `triage_history` table.

## Verification already run (all passing)

```
cd /Users/joshuahwang/conductor/workspaces/sthsasb-com/irvine
npx tsc --noEmit                     # clean
npx eslint src/                      # clean
node --test tests/*.test.mjs         # 57 pass, 1 documented pre-existing
                                      # DST defect unrelated to this work, 1 todo
DATA_BACKEND=mock npx next build     # succeeds, 51 routes
```

A key check that passed: `mockDb and supabaseDb implement exactly the same
method set` / `...declare the same arity for every method` (existing tests in
`tests/mock-invariants.test.mjs`) — confirms the mock and Supabase backends
were kept symmetric despite the large surface area added to both.

## What is IN PROGRESS / exact state

Nothing is mid-edit — the working tree is in a clean, working, fully-verified
state. What's *not yet done*:

1. **Not committed.** `git status --short` in this workspace shows all the
   files above as modified/new. No `git add`/`git commit` has happened.
2. **Not pushed, no PR opened.** Josh explicitly asked for a PR at the end —
   that's the next real step once committed.
3. **Supabase backend is untestable here** — there's no live Supabase instance
   in this workspace, so `supabase.ts`'s new code (account status queries,
   triage_history table operations) is written to match the mock's logic and
   the existing code's patterns exactly, but has never actually executed
   against a real Postgres. Flag this in the PR description, same honesty
   standard PR #12 used for its own untested Supabase paths.
4. **The dev server was killed** (`pkill -f "next dev -p 3411"`) as part of
   this wind-down — nothing is running.
5. A test account was created during manual verification:
   `testkickout@students.esuhsd.org` in the **in-memory mock backend only**
   (resets on every dev-server restart) — no cleanup needed, it's not real data.
6. Two smaller items from Josh's original ask were explicitly deferred (flagged
   to him, not forgotten):
   - Redundant/decorative helper text cleanup across the opportunity modal
     steps — held off because trimming it without seeing Josh's screenshots
     risked cutting something actually useful.
   - Draft persistence (auto-save modal state) and a cold-load fade-in
     animation for signed-out visitors — not started.
   - The "How often" recurrence selector already has a "Specific dates" option
     that functionally IS custom/arbitrary dates — just not labeled "Custom".
     Flagged to Josh, not renamed, since it's a judgment call.

## Next steps, in order

1. **Review the diff yourself first** (or ask the next chat to summarize it in
   plain language) — this is a large amount of code across 20 files including
   two new database tables. Don't skip straight to committing.
2. Commit with a clear message (or a couple of logical commits — e.g. one for
   the punch-list UI fixes, one for the deactivate/delete feature, one for the
   triage undo feature — Josh's own git workflow doc prefers small reviewable
   commits over one giant one, but ask him if unsure).
3. Push and open the PR against `main`. Mention in the PR description:
   - The Supabase backend changes are written but not executed against a real
     database (see point 3 above) — same honesty pattern as PR #12/#13.
   - Two migrations ship in this PR: `0016_account_status_and_triage_history.sql`
     is purely additive (new nullable-safe column with a default, new table) —
     safe to run whenever, no ordering constraint like PR #12's 0013/0015 pair.
4. After merge, if Josh wants the deferred items (helper-text cleanup, draft
   auto-save, cold-load fade animation, "Custom" recurrence naming), those are
   still open — resume from the punch list above.

## Commands and file paths needed

- Repo root: `/Users/joshuahwang/conductor/workspaces/sthsasb-com/irvine`
- To run locally against the mock backend:
  ```
  DATA_BACKEND=mock AUTH_SECRET=dev-secret-dev-secret-dev-secret \
    ADMIN_SETUP_CODE=devcode npx next dev -p 3411
  ```
  Dev admin login: `imjoshuahwang@gmail.com` / `asb-dev` (mock backend only,
  seeded in `src/lib/data/mock.ts`).
- Full file list touched (also in `git status --short` above):
  `src/lib/types.ts`, `src/lib/data/index.ts`, `src/lib/data/mock.ts`,
  `src/lib/data/supabase.ts`, `src/app/admin/actions.ts`,
  `src/app/admin/students/actions.ts` (new),
  `src/app/admin/students/[email]/page.tsx`, `src/app/admin/students/page.tsx`,
  `src/app/admin/students/student-directory.tsx`, `src/app/admin/triage/page.tsx`,
  `src/app/login/actions.ts`, `src/app/login/register-wizard.tsx`,
  `src/app/globals.css`,
  `src/components/admin/opportunity-planner/edit-shift-dialog.tsx`,
  `src/components/admin/opportunity-planner/planner-dialog.tsx`,
  `src/components/admin/triage-deck.tsx`,
  `src/components/admin/student-status-card.tsx` (new),
  `src/components/admin/triage-history-panel.tsx` (new),
  `src/components/shell/sidebar.tsx`,
  `src/components/ui/student-id-input.tsx` (new),
  `supabase/migrations/0016_account_status_and_triage_history.sql` (new).

## Gotchas (learned the hard way this session, useful for the next chat)

- **Conductor workspace staleness is real.** This exact workspace sat 15
  commits behind `origin/main` because a different chat's PR #12 (an
  8,000-line rewrite) merged while this one was open. Always
  `git fetch && git log origin/main..HEAD` before trusting a long-lived
  workspace's starting point.
- **This repo's ESLint config enforces React Compiler purity rules**
  (`react-hooks/purity`, `react-hooks/set-state-in-effect`,
  `react-hooks/refs`) — stricter than typical Next.js defaults. Concretely:
  never call `crypto.randomUUID()`/`Math.random()` as a `useRef`/`useState`
  *initializer argument* (that expression runs during render) — generate it
  lazily inside an event handler instead. Never read `ref.current` inside JSX
  during render — mirror it into real state, set from the same event handler
  that mutates the ref.
- **`Account.status` / `StudentSummary.accountStatus` needed an explicit cast**
  (`as StudentSummary["accountStatus"]`) in both `mock.ts` and `supabase.ts` —
  TypeScript's fresh-object-literal-type-widening otherwise collapsed a
  `SomeLiteralUnion | undefined ?? "newLiteralNotInThatUnion"` expression to
  plain `string` when the object literal wasn't contextually typed against
  the target interface (a `.map().sort()` chain breaks that contextual
  typing). If this pattern recurs elsewhere, the same explicit cast is the
  fix — don't spend time re-diagnosing it.
- **No `node_modules` existed in this workspace at session start** — always
  run `npm install` before assuming `npx tsc`/`next build` will work in a
  fresh Conductor workspace.
