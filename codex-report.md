# UI performance implementation report

Date: 2026-09-03

Workspace: `sthsasb-com/bucharest`

PR merge base: `origin/main` at `40b204e`

Performance measurement base: `origin/main` at `5eb605e`. The later `main` change only touched the unrelated Admin Hours feature, so it does not affect the measured routes or bundle comparison.

Status: **DONE_WITH_CONCERNS**. Four GPT-5.6 Terra agents implemented separate, non-overlapping performance lanes. The combined app passes tests, focused lint, TypeScript, a production build, and production-mode browser smoke checks. No deployment, production mutation, or live Supabase test was performed.

## Outcome

The initial JavaScript needed by the three most affected entry routes is smaller:

| Route | `origin/main` gzip | This branch gzip | Change |
| --- | ---: | ---: | ---: |
| Student home | 130,940 bytes | 117,747 bytes | -13,193 bytes (-10.1%) |
| Login | 105,224 bytes | 59,735 bytes | -45,489 bytes (-43.2%) |
| Admin calendar | 129,249 bytes | 120,475 bytes | -8,774 bytes (-6.8%) |

These are deterministic production-build measurements from the route manifests. Total generated static JavaScript, including chunks that are now loaded only after an interaction, fell from 2,181,556 to 2,159,901 raw bytes (-21,655 bytes, -1.0%). The larger route gains come from moving optional work out of the initial load rather than deleting the features.

## What the four lanes fixed

### 1. Public and student UI

- Removed `date-fns` from the client-side opportunity and message formatting path, using built-in English date formatting with checked output parity.
- Moved the Telegram QR confirmation code out of every opportunity card's first load. It now loads only after a signup succeeds.
- Reworked event grouping from repeatedly filtering the whole board to a single linear pass.
- Memoized category filtering so unrelated rerenders do not filter the board again.
- Made opportunity images load and decode without blocking the first card paint. Their fixed card region still reserves space, so this does not introduce layout movement.
- Overlapped public board, opportunity, plan, session-dependent signup, message, announcement, leaderboard, and staff-roster reads where their results do not depend on each other.

### 2. Admin UI

- Removed serial database waits from the normal linked `/admin/signups` route and `/admin/gatsby` load.
- Moved the calendar QR dialog and QR library out of the initial admin calendar bundle. They load only after “Calendar QR” is pressed.
- Deferred large student-directory and club-table filtering/sorting so typing remains responsive while React processes the list.

### 3. Shared shell and controls

- Stopped the shared table wrapper from reconciling the table on every horizontal-scroll event. State changes only when an edge fade actually changes.
- Replaced broad `transition-all` rules on buttons, badges, and tabs with the exact visual properties they animate. This avoids accidental layout/property animation work.
- Moved the multi-step registration wizard out of the initial sign-in bundle. It loads when “Create account” is selected.

### 4. Server and data loading

- Started independent Supabase triage reads together instead of placing clubs, roster/leaderboard, decisions, snoozes, and pending hours behind the opportunity/signup chain.
- The normal non-empty triage path still performs the same 11 queries, but its remote dependency depth drops from five sequential layers to three.
- Added a focused regression test proving the five independent reads start together.
- Authentication, privacy gates, cache invalidation, and data freshness were not relaxed.

## Integration review correction

The first browser run caught an issue the agents' build checks did not: the newly deferred calendar dialog mounted in the already-open state, so its old “set the URL when open changes” logic never ran on the first visit. The dialog opened but remained on “Generating…” without a QR canvas.

I corrected the client-only mount initializer, rebuilt, and reran the browser check. The final receipt is:

```text
Element [role=dialog] appeared
{"dialog":true,"canvas":true,"button":null}
(no console errors)
```

The deferred registration flow was also opened in the production build. Its full form appeared after selecting “Create account,” with no console errors.

## Verification receipts

### Full automated test suite

```text
$ npm test

Test Files  11 passed (11)
Tests       48 passed (48)
Duration    1.74s
exit 0
```

### Focused application lint

```text
$ npx eslint 'src/app/(site)' src/app/admin src/app/login/login-card.tsx \
  src/components/admin src/components/cards src/components/student \
  src/components/ui src/lib/data/supabase.ts \
  src/lib/data/__tests__/triage-loading.test.ts
[no output]
exit 0
```

### Next route types and TypeScript

```text
$ npx next typegen && npx tsc --noEmit
Generating route types...
✓ Types generated successfully
exit 0
```

### Integrated production build

```text
$ DATA_BACKEND=mock npm run build
▲ Next.js 16.3.2 (Turbopack)
✓ Compiled successfully in 1426ms
Finished TypeScript in 2.2s
✓ Generating static pages using 9 workers (51/51) in 175ms
exit 0
```

### Production-mode browser timing

This is an absolute local smoke measurement, not a direct comparison with Vercel network timing:

```text
$ browse goto http://127.0.0.1:3410/
Navigated to http://127.0.0.1:3410/ (200)
ttfb         171ms
domReady     202ms
total        236ms
{"fcp":208,"requests":23,"transfer":336511,"scripts":264545}
```

The live site was captured before implementation for context:

```text
$ browse goto https://sthsasb.com
Navigated to https://sthsasb.com (200)
ttfb         8ms
domReady     291ms
total        331ms
{"fcp":304,"requests":33,"transfer":372045,"scripts":287865}
```

Those runtime numbers come from different hosts and cache states, so they are not presented as a controlled before/after. The route-manifest byte comparison above is the controlled base-to-branch evidence.

### Diff hygiene

```text
$ git diff --check
[no output]
exit 0
```

## Files changed

- Public routes and cards: `src/app/(site)/**`, `src/components/cards/**`, and `src/components/student/opportunity-message-banner.tsx`
- Admin routes and components: calendar, Gatsby, signups, student directory, club table, and the new calendar QR launcher
- Shared client UI: login card, button, badge, tabs, and table wrapper
- Data layer: `src/lib/data/supabase.ts` and a new focused triage-loading test

There are 20 modified tracked source files and seven new source/test files. `codex-report.md` is also replaced with this report, as required by the workspace instructions.

## Automated coverage audit

- Two bounded test-generation passes added 20 behavior-level tests for route scheduling, triage success and error paths, date formatting, event grouping, and message timestamps.
- The final audit covers 22 of 30 identified performance paths (73%), above the 60% release minimum and below the 80% target.
- The eight remaining gaps require browser interaction checks: deferred directory and club search, board filtering, lazy image loading, deferred registration and signup QR chunks, the calendar QR lifecycle, and shared table/transition behavior.

## Browser gap closure

All eight remaining interaction paths were checked in a production-mode browser against the mock backend:

- Student and club searches kept the typed value immediate, then settled from 8 to 1 and 46 to 1 matching rows respectively.
- Board category switching retained the expected event without console errors.
- Registration loaded the full form only after selecting Create account; a successful real mock signup loaded its Telegram confirmation only after the server accepted the signup.
- Calendar QR opened correctly on the first visit, closed, reopened with its canvas and local origin URL, and accepted its download and print actions without errors.
- Mobile table fades changed from right-only, to both edges, to left-only as the table moved across its scroll range. Computed Button and Tabs transitions listed only explicit properties.
- Because the mock opportunities have no image URL, a rendered-component contract now proves the fixed image region and exact browser attributes `loading="lazy"` and `decoding="async"`. It also guards Button and Badge against `transition-all` regressions.

The browser pass also exposed one adjacent local-production problem: logout returned 403 when the browser used `127.0.0.1` but Next reconstructed the route URL as `localhost`. The CSRF check now also accepts the exact request Host origin while still rejecting a different Origin. The rebuilt browser flow redirects to login, clears the session cookie, and reports no console errors.

## Concerns and boundaries

- The Supabase improvement is proven by control-flow and a regression test, not by live database timing. No live Supabase credentials were used.
- If the opportunity query fails, the newly parallel independent triage reads may already have started. The page still fails closed with the same error behavior, but a small amount of unused read work can occur on that error path.
- `npm ci` reported one pre-existing moderate dependency advisory. No dependency versions changed in this work.
- The first isolated base build attempt used a symlinked `node_modules`; Next 16 Turbopack rejects package symlinks that point outside the project root. The base build was rerun with a hard-linked dependency tree and succeeded. This was a measurement-environment issue, not an app failure.
- No deployment or production mutation was requested or performed.

---

## Admin transitions PR checkpoint

Date: 2026-09-03

All 20 requested restrained admin transitions are implemented. This includes
Dashboard tiles/list rows and announcements; Triage history; Opportunities
cards, controls, status, and colour swatches; Signups roster swapping,
underlining, and attendance success tint; Hours population/row/total feedback;
Calendar month/day feedback; Audit filtering; and Settings panels.

Hidden `/admin/gatsby` and `/admin/clubs` transition changes are absent. The
Gatsby loading-spinner edit was removed. The existing measured tab indicator is
now opt-in, so unrelated tab sets mount no observers.

Final verification after rebasing onto `origin/main` at `468db16`:

```text
$ npx tsc --noEmit
[no output, exit 0]

$ npx eslint src/components/admin/signups-view.tsx src/components/admin/hours-sheet.tsx \
  src/components/admin/month-calendar.tsx src/app/admin/calendar/page.tsx \
  src/components/admin/audit-table.tsx src/components/ui/tabs.tsx \
  src/app/login/login-card.tsx src/app/admin/settings/page.tsx
[no output, exit 0]

$ git diff --check
[no output, exit 0]

$ DATA_BACKEND=mock npm run build
✓ Compiled successfully
✓ Finished TypeScript
✓ Generating static pages using 9 workers (51/51)
```

Mock production browser receipts confirmed the Signups swap in flight
(`opacity: 0.534803`, `translateY: 2.79px`), Hours selection pill and success
pulse, Hours detail reveal, Audit table-level crossfade, Calendar controls/day
detail, Settings tabs, all ten Admin navigation labels on desktop and mobile,
and reduced-motion `transition: none` behavior. Browser console checks found no
errors. Mock writes used for the checks reset when the local server stops.

The only unforced path is a deliberately failing announcement-deletion response;
its clean restore behavior is implemented but was not falsified against a live
failure. The pre-existing dirty baseline prevents a controlled CSS/JS size delta
or long-task comparison, so neither is claimed as passing evidence.
