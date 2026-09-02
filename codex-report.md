# Admin login production debug report

## Outcome

PR #15 is merged and deployed to production, but it did not fix the screenshot's
crash. The exact failing reference, `1994580779`, came from production Supabase
missing the `accounts.status` column introduced by migration 0016. The code deploy
and the database deploy were out of sync.

This patch keeps `/` and `/admin` available during that deploy-order window. It
tries the new `accounts(email, status)` read first, then retries the older
`accounts(email)` shape only for the exact missing-column errors. Every other
database error still fails loudly. Accounts from the old schema are treated as
active, matching behavior before account deactivation existed.

Logout now uses a full POST/303 navigation and sends `Clear-Site-Data: "cache"`.
That prevents Chromium's Back button from repainting a cached admin sidebar with
Mr. Pham's name after the session cookie has been deleted.

The existing session cookie lasts 30 days. HTTP cookies expire by time, not by a
count of logins; while the cookie is valid there is no new login to count. I
interpreted “about 10 logins” as “remain signed in across at least ten visits.”
Twelve authenticated hard page visits passed and the cookie remained present.

## Production evidence

PR #15 merge and deployment:

```text
PR:      #15 Fix Pham admin access and streamline admin loading
Merged:  2026-09-02T16:32:02Z
SHA:     4f566ad6138b754c4295279cf6ccfd765c34cc38
Vercel:  Deployment has completed
Target:  Production
```

`vercel inspect` showed the production deployment is ready and owns the live
aliases:

```text
id      dpl_14SK5QqvUfroRt7Do219Y7ookt1f
target  production
status  Ready
url     https://sthsasb-jowbq8x4t-imjoshuahwang-7950s-projects.vercel.app
aliases https://sthsasb.com
        https://www.sthsasb.com
```

The saved Comet cookie reproduced the supplied screenshot at
`https://sthsasb.com/admin`. Browser output:

```text
@e1 [button] "Try again"
@e2 [button] "Back to opportunities"
console: Error: Minified React error #441
```

The matching Vercel runtime log is the root-cause receipt:

```text
λ GET /admin
Error: accounts list failed: column accounts.status does not exist
digest: '1994580779'
```

Production `/admin/settings` did load with the saved cookie and exposed the
administrator-only password-reset form. That proves PR #15's `phamma@esuhsd.org`
role fix is live; the remaining crash is the missing database column, not another
email typo.

## Root cause and patch

- `src/lib/data/supabase.ts`: `listStudents()` selected `accounts.status`
  unconditionally. Production has not applied
  `supabase/migrations/0016_account_status_and_triage_history.sql`, so PostgREST
  rejected the whole request. The new compatibility reader retries the legacy
  email-only shape only for PostgreSQL `42703` or PostgREST `PGRST204` errors that
  name both `accounts` and `status`.
- `src/app/logout/route.ts`: adds a POST logout endpoint that deletes the session,
  rejects cross-origin requests, redirects with HTTP 303, and clears the browser
  document cache.
- `src/components/student/sign-out-button.tsx`: submits the logout as a normal
  form instead of a client-side Server Action transition.
- `src/proxy.ts`: excludes `/logout` from the incomplete-profile redirect so a
  student can always end their session.
- `src/lib/auth/__tests__/deriveRole.test.ts`: covers the exact production error,
  the email-only retry, the Pham admin role, and a remembered session of at least
  ten days.
- `src/app/logout/__tests__/route.test.ts`: covers cookie deletion, the 303/cache
  response, cross-origin rejection, and the proxy exclusion.

## Browser verification

Before the logout patch, browser Back restored the private page after logout even
though `asb_session` was gone:

```text
after logout: http://localhost:55090/login
Back -> http://localhost:55090/admin/settings
... Mr. Pham phamma@esuhsd.org ...
cookies: no asb_session
```

After the patch:

```text
after logout: http://localhost:55090/login
Back -> http://localhost:55090/login?next=/admin
Sign in / Create account / School email / Password
```

The retained-login pass made twelve authenticated requests:

```text
visit 1:  /admin/settings (200)
visit 2:  /admin/settings (200)
...
visit 10: /admin/settings (200)
visit 11: /admin/settings (200)
visit 12: /admin/settings (200)
asb_session: present, HttpOnly, SameSite=Lax
```

## Verification receipts

Focused regression test first failed before the compatibility helper existed:

```text
FAIL legacy production schema > recognizes the missing accounts.status error
TypeError: isMissingAccountsStatusColumn is not a function
Test Files 1 failed
Tests      1 failed | 2 passed
```

Final test and build output:

```text
npm test
Test Files  2 passed (2)
Tests       14 passed (14)

node --test tests/*.test.mjs
tests 58
pass 57
fail 0
todo 1

npx eslint src
(no output; exit 0)

npx tsc --noEmit
(no output; exit 0)

DATA_BACKEND=mock ... npm run build
Compiled successfully
Finished TypeScript
Generating static pages (52/52)
/logout  dynamic route
```

The one `todo` is the repository's existing documented DST defect in
`tests/recurrence-edges.test.mjs`; it is not a failure and is unrelated to auth.

## Remaining deployment requirement

Migration 0016 still needs to be applied through the project's normal Supabase
migration process. This PR restores current pages against the old schema, but
account deactivation and triage history cannot work fully until the database owns
their column/table. The workspace is not linked to the Supabase project and has no
database password, so no live schema mutation was attempted.

## Status

DONE_WITH_CONCERNS: code patch and browser regressions pass; the production schema
still requires migration 0016 after merge.
