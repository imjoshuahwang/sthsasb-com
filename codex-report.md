# Red-team code audit and merge report

Date: 2026-09-03
Branch: `red-team-code-optimization`
Target: `origin/main`
Release: `0.2.2.0`

## Outcome

Six GPT-5.6 Sol agents at high reasoning reviewed six independent hotspots, fixed demonstrated bugs and performance problems, and returned scoped reports under `.context/red-team/`. The combined implementation was integrated with the latest `origin/main`, its conflicts were resolved, and the result passed the full local verification gate.

## Six hypotheses and results

1. **Supabase adapter:** Complete reads could truncate at PostgREST's 1,000-row cap even though the shipped seed already has 1,017 hours rows. Added deterministic pagination, parallelized independent reads, removed repeated work where compatible with main, and made failed undo cleanup stop before recording false success.
2. **Admin server pages:** Calendar, Students, Triage, and Dashboard had avoidable data waterfalls or duplicated request work. Added smaller Suspense boundaries, concurrent reads, request-local memoization, valid query parsing, and school-timezone date handling.
3. **Triage client:** Fast responses, failed requests, deck switching, cancelled pointers, overlapping history reversions, and component unmounts could lose or misorder cards. Added deferred reconciliation, transport recovery, timer cleanup, pointer-cancel handling, mutation locking, and disclosure accessibility state.
4. **Authentication/session:** Profile completion could refresh an invalidated session; legacy cookies bypassed reset/deactivation checks; malformed base64url signatures were accepted; an empty scrypt hash could authenticate any password. Session cookies are now generation-bound and canonical, secure reads require an active matching account, and password-hash parameters are validated before crypto work.
5. **Gatsby API/chat:** A final SSE frame could be dropped, downstream cancellation was not propagated, chat cost/body limits were incomplete, malformed bearer headers were accepted, and three management routes returned internal exception text. Added bounded request/response handling, pull-driven cancellable streaming, exact bearer parsing, provider limits/timeouts, and generic 500 responses.
6. **Schedule/planner:** Nonexistent DST times resolved backward, civil dates depended on the host timezone, empty manual schedules could throw a TypeError, date arrays were unbounded, previews expanded twice, and display time used the browser timezone. Replaced host-local calendar math with UTC civil math, fixed DST resolution and validation, capped inputs, eliminated duplicate expansion, and rendered school-local output.

One suspected duplicate-club hint mismatch was traced through `buildTriageCards` and rejected: the product deliberately emits one aggregate club-review card. No change was made for that false positive.

## Moving-main reconciliation

`origin/main` first advanced from `1e62315` to `468db16` while the lanes were running. Git refused the first integration because main overlapped `package-lock.json`, `src/app/admin/calendar/page.tsx`, and `src/lib/data/supabase.ts`.

Calendar and lockfile changes merged automatically. Supabase triage loading was reconciled to keep both sets of guarantees:

- supporting reads start together;
- signup reads wait for opportunity IDs and skip the table for an empty queue;
- signup reads stay scoped instead of fetching unrelated rows;
- paginated reads remain complete past 1,000 rows;
- read and cleanup errors remain fail-closed.

The main-branch triage performance tests initially exposed five integration failures. After the reconciliation, the focused data gate returned `2 passed` files and `8 passed` tests; the later full suite returned green.

Before release, `origin/main` advanced again to `1fda9d0` with restrained admin transitions. The requested rebase preserved those transition changes and combined the triage-history mount/unmount animation with this branch's mutation lock, immediate reverted state, request error handling, and disclosure accessibility attributes.

## Coverage

The first independent coverage audit scored direct behavioral coverage at 42% and listed 14 gaps. Two bounded test-generation passes added 20 behavior tests without production changes. Final assessed changed-path coverage is **92% (22 of 24 changed application files)**.

The remaining two changed client files are gesture-heavy triage surfaces. They passed lint, typecheck, and build, but still need a browser/trackpad regression harness for automated pointer, wheel, reduced-motion, and timing interleavings.

## Verification receipts

Final commands:

```text
git diff --check
npx next typegen
npx tsc --noEmit
npx eslint src tests
npm test
node --experimental-strip-types --test tests/*.test.mjs
DATA_BACKEND=mock npm run build
npm audit --omit=dev
```

Final summaries:

```text
Next route types: generated successfully
TypeScript: exit 0
ESLint (src + tests): exit 0
Vitest: 27 files passed, 94 tests passed
Node invariants: 61 passed, 0 failed, 0 todo
Next 16.3.2 production build: compiled successfully, 51 routes generated
npm audit --omit=dev: found 0 vulnerabilities
git diff --check: exit 0
```

The Node test process still prints its existing `MODULE_TYPELESS_PACKAGE_JSON` and `module.register()` deprecation warnings. They do not fail the suite and were not expanded into a package-module migration in this work order.

## Residual boundaries

- Supabase behavior is covered with adapter mocks, not a live PostgreSQL/Supabase replay. Multi-write undo and email-change flows are still not database transactions.
- Gatsby streaming is covered against mocked upstream streams; no paid OpenRouter call was made. Chat and login rate limits remain per-process and reset across server instances.
- No browser-rendered planner or real trackpad triage QA was run.
- Legacy v1/v2 sessions now require users to sign in once again so password-reset and deactivation checks cannot be bypassed.

## Lane reports

- `.context/red-team/lane-1-supabase.md`
- `.context/red-team/lane-2-server-pages.md`
- `.context/red-team/lane-3-triage-client.md`
- `.context/red-team/lane-4-auth-session.md`
- `.context/red-team/lane-5-gatsby-api.md`
- `.context/red-team/lane-6-schedule-planner.md`
