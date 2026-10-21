# Gatsby feature inventory

Snapshot taken 2026-10-19 at `8fef2a9` (issue #45). Status comes from a fast code read plus one test run, not from clicking through the app:

- **works**: the code is there and a test covers it, and the test passed.
- **broken**: a test fails, or the code plainly can't do what it says.
- **unverified**: the code is there but nothing exercises it end to end. Most UI falls in this bucket until the preview from #52 exists.

Test run: `npx vitest run` gave 35 files and 131 tests passing. `node --test tests/*.test.mjs` (the second half of `npm test` and the CI release gate) gave **4 failing of 88**, all with "That event has already ended." The mock seed events are dated in the past (see Background below). `tsc --noEmit` by itself complains that `PageProps`/`LayoutProps` are missing. That's expected, because `npm run typecheck` runs `next typegen` first.

## Auth (`src/app/login`, `src/app/logout`, `src/lib/auth`, `src/proxy.ts`)

| Feature | Where | Status |
|---|---|---|
| Student registration wizard (email, password, profile fields) | `login/actions.ts` `register` | works (register-wizard, password tests) |
| Sign in (student / staff / admin, single form) | `login/actions.ts` `signIn` | works (actions, session tests) |
| Role from email (admin allowlist > student domain > staff domain) | `lib/auth/index.ts` `deriveRole` | works, but an **unknown domain falls back to `student`** (fails open) |
| Session cookie plus session-generation revocation | `lib/auth/session.ts`, migration 0013 | works (session-state tests) |
| Post-login redirect by role and a safe `next` param | `lib/auth/redirect.ts` | works (auth-redirect tests) |
| Logout (POST route plus server action) | `logout/route.ts`, `signOut` | works (route regression tests) |
| Proxy redirects an incomplete student profile to `/welcome` | `src/proxy.ts` | works (proxy test) |
| Per-instance login throttle | `lib/auth/throttle.ts` | works (throttle tests) |
| Distributed (DB) login throttle | migration 0024, `AUTH_THROTTLE_ENABLED` | unverified: **off by default** (#43) |
| Admin clears a student's login throttle | `admin/students/actions.ts` `clearLoginThrottleSupportAction` | works (throttle-support test) |

## Student (`src/app/(site)`, `src/components/student`)

| Feature | Where | Status |
|---|---|---|
| Home / opportunity board (buckets, search) | `(site)/page.tsx`, `lib/opportunity-buckets.ts` | unverified (page test only) |
| Welcome: finish student profile | `(site)/welcome` `completeStudentProfile` | unverified |
| Opportunity detail | `(site)/o/[id]` | unverified (perf contract test) |
| Sign up for opportunity / waitlist | `components/student/actions.ts` `signUpForOpportunity` | **broken** in mock: seed events have ended, so signup is rejected (node tests 29, 30) |
| Cancel my signup, promote first waitlisted | `cancelMySignup` | **broken** in mock (same cause) |
| My hours (`/me`): totals, history, staff notes | `(site)/me` | unverified |
| Request hours manually | `(site)/me/actions.ts` `requestHoursAction`, migration 0005 | unverified |
| Leaderboard / standings | `(site)/leaderboard`, migration 0003 | unverified |
| Clubs directory | `(site)/clubs` | unverified, **hidden from nav** (`lib/nav.ts`) |
| Club form submit plus success page | `(site)/clubs/actions.ts` `submitClubForm` | unverified, no Daisy hand-off yet (#47) |
| Student settings dialog | `components/student` | unverified |

## Staff / admin (`src/app/admin`)

Staff and admin share `/admin`. The admin allowlist holds the destructive actions.

| Feature | Where | Status |
|---|---|---|
| Dashboard | `admin/page.tsx` | works (dashboard-model tests) |
| Triage deck: approve/reject hour requests and attendance, keyboard shortcuts | `resolveTriageCardAction` | works (triage keyboard and loading tests) |
| Triage history, undo one / undo-from | `listTriageHistoryAction`, `undoTriage*` | unverified |
| Opportunities CRUD | `create/update/deleteOpportunityAction` | unverified |
| Event planner: create plan, recurring series, copy event, scoped edits | `createEventPlanAction`, `copyEventAction`, `updateSeriesAction`, `updateEventAction` | **broken** in mock: copy and scoped-edit tests fail on ended seed events (node tests 22, 34); recurrence logic itself works |
| Delete event | `deleteEventAction` | works (supabase-p0-delete-race test) |
| New Event draft recovery (localStorage) | admin planner | unverified |
| Calendar view | `admin/calendar` | unverified |
| Signups: mark attendance, remove signup | `admin/signups/actions.ts` | unverified (signup-rejection-status test) |
| Hours: adjust one student, bulk adjust | `admin/hours/actions.ts` | unverified |
| Reset student password | `resetPasswordAction` | unverified |
| Students list, search, detail page | `admin/students`, `lib/student-search.ts` | works (student-search tests) |
| Rename / change email / edit profile / set grade | `admin/students/actions.ts`, `setStudentGradeAction` | unverified |
| Grades CSV import | `lib/import/grades-csv.ts` | unverified |
| Deactivate / restore student | `deactivateStudentAction`, `restoreStudentAction` | unverified |
| Permanently delete student (name confirm) | `permanentlyDeleteStudentAction`, migrations 0021/0022 | works (permanently-delete tests) |
| Send student a note | `sendStudentNoteAction`, migration 0020 | unverified |
| Announcements create/delete | `create/deleteAnnouncementAction` | works (announcements-model tests) |
| Clubs table | `admin/clubs` | unverified, hidden from nav |
| Settings | `admin/settings` | unverified |
| Audit log viewer | `admin/audit`, `lib/audit-actors.ts` | works (audit-table, audit-actors tests) |

## Background / ops

There's no cron and no scheduled job. Everything runs on request.

| Feature | Where | Status |
|---|---|---|
| Backend switch `DATA_BACKEND=mock\|supabase`, refuses to start unset in prod | `lib/data/index.ts` | works (deployment-config test) |
| In-memory mock backend plus seed | `lib/data/mock.ts`, `lib/data/seed` | **broken**: seed event dates are in the past, so mock signups and copies fail |
| Admin/public read caches | `lib/data/admin-cache.ts`, `public-cache.ts` | unverified |
| Ops event logging with redaction | `lib/ops/events.ts`, `redaction.ts` | works (monitoring-readiness test) |
| CI release gate (mock-backed) | `.github/workflows/release-gate.yml` | **broken**: it runs `npm test`, which includes the 4 failing node tests |
| Schema drift check / type generation | `scripts/check-schema-contract.mjs`, `generate-schema-types.mjs` | works (schema-contract test) |
| Migration recovery runbook script | `scripts/migration-recovery.mjs`, `docs/migration-recovery-runbook.md` | works (migration-recovery test) |
| Atomic DB contract test (needs a real DB) | `scripts/run-atomic-db-test.mjs` | unverified |

## Data model touchpoints (`supabase/migrations`)

| Migration | Adds / changes |
|---|---|
| 0001 | Base schema: students, opportunities, signups, hours_entries, audit_log, club_submissions (plus legacy asb_tasks, asb_messages, paperwork_items) |
| 0002 | Gatsby manager changes (no new tables) |
| 0003 | Triage, standings, announcements |
| 0004 | Accounts (password auth) |
| 0005 | Hours requests |
| 0006–0008 | Club uniqueness, announcement kind, club category |
| 0009 | Student profiles, triage snoozes |
| 0010 | Historical hours import |
| 0011, 0015 | Indexes, hours bounds |
| 0012 | Drops paperwork Drive URL |
| 0013 | Session generation (revocation) |
| 0014, 0018 | Attendance-award and signup→hours uniqueness |
| 0016 | Account status (deactivate), triage history |
| 0017, 0019 | Opportunity events and series, event_id NOT NULL |
| 0020 | Student messages (notes) |
| 0021, 0022 | Permanent student delete, event security repair |
| 0023 | Transactional staff writes (RPCs) |
| 0024 | Distributed login throttle |
| 0026 | Hours-request limits (24h, 1,000 chars, 5 pending) |
| 0027 | Leaderboard and signup-count RPCs |
| 0028 | Pending staff status, pre-account roster |
