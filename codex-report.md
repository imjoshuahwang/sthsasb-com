# Wave 5 report — red-team auth, contention, and browser QA

## Outcome

Wave 5 completed as a report-only validation pass. The three required detailed reports are in `.context/wave5/`:

- `5a-red-team.md`
- `5b-load-test.md`
- `5c-qa.md`

No product source was changed.

## Evidence

```text
# 200 concurrent board requests
HTTP codes: 200 x 200
p50: 6.244690s
p95: 6.395540s
max: 6.409373s

# 200 concurrent unique signups for one capacity-10 event
HTTP codes: 200 x 200
confirmed: 10
waitlist: 190
unique waitlist positions: 190
p50: 1.736284s
p95: 2.006776s
max: 2.040985s

# post-run admin UI
10/10 confirmed · 190 waitlisted
```

Auth checks confirmed a generic unknown-credential response and that sign-out blocks direct and Back-history access to `/admin` by redirecting to `/login?next=/admin`.

## Result

No confirmed application defect appeared in the inspected desktop/mobile and route sweep. The result is `DONE_WITH_CONCERNS`, rather than an unconditional sign-off, because separate student/staff browser sessions, several registration edge cases, expiry simulation, and an explicit visible rate-limit response were not independently verified. See the individual reports for exact scope and screenshots.

## Push verification

```text
$ git fetch origin main && git merge origin/main --no-edit
# exit 0; merged origin/main as d54ac9e

$ npx tsc --noEmit
# exit 0

$ npx eslint src/
# exit 0

$ git diff --check
# exit 0

$ npm run build
# exit 0; Next.js 16.3.2, 46 static pages generated

$ gstack-redact --from-file codex-report.md --repo-visibility private --json
# exit 0; HIGH 0, MEDIUM 0, LOW 0, WARN 0
```

The repository has no `VERSION` or `CHANGELOG.md`; the existing `package.json`
version is `0.1.0`. No application test runner is configured in this checkout.

---

# Sign-in routing fix report — 2026-08-31

## Outcome

Fixed the route decision that could send Mr. Pham or another staff member to
the student experience immediately after a successful sign-in.

## Root cause

`src/lib/auth/redirect.ts` accepted any same-site `next` path for staff. For
example, an unauthenticated visitor at `/me` signs in through
`/login?next=/me`; the authenticated staff session then returned to `/me`, a
student page, instead of the staff dashboard.

## Fix

Staff and admins now honor `next` only when it is an `/admin` path. A
student/public `next` path sends them to `/admin`. Students retain their safe
student destination and are still prevented from entering `/admin`.

## Evidence

```text
$ node --test tests/auth-redirect.test.mjs
✔ staff and admins return to the admin dashboard after a student-page sign-in
✔ students retain safe student destinations and cannot enter admin routes
ℹ pass 2
ℹ fail 0

$ npx eslint src/lib/auth/redirect.ts tests/auth-redirect.test.mjs
# exit 0

$ npm run build
✓ Compiled successfully
✓ Finished TypeScript
✓ Generating static pages using 9 workers (46/46)
```

## Files changed

- `src/lib/auth/redirect.ts`
- `tests/auth-redirect.test.mjs`
- `VERSION` (added as `0.1.0.0`, matching `package.json`'s `0.1.0`)

## Status

DONE. The test reproduces the reported staff `next=/me` path and proves it now
lands at `/admin`. No browser pass was run in this work order.

---

# Student sidebar and leaderboard follow-up — 2026-08-31

## Outcome

- Student navigation is permanently full-width. The collapse/expand controls,
  keyboard toggle, persisted collapse preference, and icon-only footer states
  have been removed.
- The Gatsby wordmark in the student sidebar is now 56px high (was 36px).
- The Supabase leaderboard directory query now reads the roster `name` field
  and treats it as authoritative. A historical hours row whose `student_name`
  contains an email can no longer make that email appear as the student's
  leaderboard name when a roster name is available.

## Verification

```text
$ ./node_modules/.bin/eslint src/components/shell/sidebar-shell.tsx src/components/shell/student-sidebar.tsx src/components/shell/app-shell.tsx 'src/app/(site)/layout.tsx' src/lib/nav.ts src/lib/data/supabase.ts
# exit 0

$ git diff --check
# exit 0
```

The fresh workspace did not have its own dependencies installed, so the
focused lint command temporarily used the matching `node_modules` from the
`tel-aviv` Conductor checkout and removed that temporary link afterward.
