# Pham login regression and readiness pass

## Outcome

The admin fallback now recognizes `phamma@esuhsd.org` everywhere it is used.
Mr. Pham's mock account signed in locally and loaded the admin dashboard plus
students, hours, and settings as an administrator. The stale-session escape
from the global error page is now a hard page navigation, so it cannot reuse a
client-side RSC payload after sign-out.

The eight requested admin pages now stream a page-shaped loading state around
their data-backed content: audit, calendar, clubs, Gatsby, opportunities,
signups, a student detail, and settings.

One concrete student-flow bug was also fixed: the club form used to offer
"File as an update" for a duplicate, but both databases reject that operation.
It now truthfully offers editing the details or asking ASB staff to update the
existing filing. The impossible write path was removed.

## Changes

- Corrected the email in the admin fallback, example environment file, and
  mock seed/name lookup.
- Added Vitest and one focused regression test. Its configuration deliberately
  runs only app tests, avoiding unrelated bundled tooling tests; a test-only
  `server-only` shim lets the auth module load outside Next's compiler.
- Changed the global-error escape from a Next client link to an ordinary
  anchor, with an inline lint explanation.
- Applied the existing dashboard Suspense pattern and matching skeletons to
  the eight named admin routes.
- Removed the misleading duplicate-club update submission from both UI and
  action handling.

## Browser evidence

Local mock login used `phamma@esuhsd.org` with the mock password. The browser
landed at `/admin`; its sidebar identified **Mr. Pham / phamma@esuhsd.org** and
showed the full admin navigation. These pages all rendered with no console
errors: `/admin/audit`, `/admin/calendar`, `/admin/clubs`, `/admin/gatsby`,
`/admin/opportunities`, `/admin/signups`,
`/admin/students/atran12%40students.esuhsd.org`, and `/admin/settings`.

The duplicate-club walkthrough submitted the existing Aerospace and Rocketry
Club and showed:

```text
“Aerospace and Rocketry Club” already filed for 2026-27
A new filing would create a duplicate. Edit the details and use a different
club name, or ask ASB staff to update the existing filing.
Edit details
```

Normal sign-out redirected to `/login`, whose visible content was only:

```text
Sign in / Create account / School email / Password / Sign in
```

No global-error screen was deliberately manufactured in local QA, so the
actual error-boundary click-through remains source-verified rather than
browser-reproduced. Production confirmation still requires Mr. Pham to sign
in with his real account after deployment. If that still reaches the error
screen, stop and investigate it as a separate bug.

## Verification receipts

```text
npm test -- --reporter=verbose
Test Files  1 passed (1)
Tests  1 passed (1)
```

```text
npx tsc --noEmit
npx eslint [all changed application/test files]
exit 0
```

```text
DATA_BACKEND=mock AUTH_SECRET=... ADMIN_SETUP_CODE=devcode npm run build
Compiled successfully
Finished TypeScript
Generating static pages using 9 workers (51/51)
```

```text
node --test tests/*.test.mjs
tests 58; pass 57; fail 0; todo 1
```

That final suite's one TODO is the pre-existing documented DST edge case:
non-existent spring-forward wall-clock time resolves to 01:30 instead of the
documented forward time. This work did not change it.

`git diff --check` is clean. The branch is still uncommitted:
`check-prs-vercel-prod-sync`.

## Rate-limiting decision report (no code changes)

The authenticated Gatsby signup/management writes and admin server actions
have no shared rate control. The existing login and Gatsby-chat limiters are
process-local memory maps, so they reset on cold start and do not coordinate
across serverless instances.

Options for a 200-student deployment:

1. Shared Redis/KV limiter: correct per-user/per-route enforcement across
   instances, but adds a vendor, credentials, request latency, and cost.
2. Vercel edge/firewall limits: protects before compute, but is usually
   IP-based and plan-dependent, so it is a coarse shield rather than a fair
   per-student or per-staff limit.
3. Supabase/Postgres atomic limiter: stays on the current data platform and
   is auditable, but needs a migration/RPC plus cleanup of expired windows.

Choose shared Redis/KV or an atomic Postgres limiter as the authoritative
identity-aware control, with edge rules optionally in front. The full endpoint
inventory and file-line evidence are in `.context/rate-limit-report.md`.
