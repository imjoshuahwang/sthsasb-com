# Admin authentication and production Admin debug

Date: 2026-09-02

Workspace: `sthsasb-com/muscat`

Scope: PRs #15 and #16, production auth/logout behavior, Admin page failures, and code-side fixes

## Outcome

The merged code from both requested PRs is present in this workspace. Four independent defects were being experienced as one broken Admin flow:

1. **Old login tabs submit an obsolete Next.js Server Action after a deploy.** Vercel logged `Failed to find Server Action` on `POST /login`. The observed platform status was 500, not 404; the exact status of Mr. Pham's original browser request is unknown. The mechanism is confirmed.
2. **Production Supabase is behind the application code.** `/admin/opportunities` is missing `opportunity_events`, and `/admin/triage` is missing `triage_history`. Those tables are introduced by committed migrations, so code and database were shipped separately.
3. **Pham was not actually guaranteed to be an admin.** The code put him in the fallback value of `ADMIN_EMAILS`, but production already has `ADMIN_EMAILS` set and that value does not contain his address. The fallback therefore never ran; his district address was derived as `staff`. Staff were allowed into the Admin shell, which hid the role error.
4. **The student route group accepted staff identities.** A signed-in staff/admin session visiting `/` rendered the student shell with Mr. Pham's real name and email instead of returning to `/admin`.

The logout endpoint added in PR #16 works. The remaining “Pham in student view” symptom came from a separate route bug: every signed-in identity, including staff/admin, was allowed to render the student layout at `/`.

I fixed the three code-side problems in this workspace and added regression coverage. The remaining database repair could not be performed because the Supabase project used by this production site is not accessible through the authenticated Supabase CLI/connector on this machine.

## Proof that both PRs are present

```text
$ git log --oneline --decorate -3
86c606e (HEAD -> debug-admin-auth-flow, origin/main, origin/HEAD) v0.1.1.0 fix: restore admin login and clear stale logout identity (#16)
4f566ad fix: restore Pham admin access and stream admin pages (#15)
06cdf2e (main) Gatsby UI fixes, student deactivation, and triage undo/history (#14)
```

Current production also points at commit `86c606e`, so this is not a case where Vercel simply failed to deploy PR #16.

## Live production findings

### Authentication and logout

A fresh login form submitted successfully to the current Server Action and returned the expected inline error for dummy credentials. A deliberately stale/unknown action reproduced the deployment mismatch, and Vercel emitted:

```text
Error: Failed to find Server Action. This request might be from an older or newer deployment.
POST /login
status: 500
```

Current production HTML has no `data-dpl-id` or `?dpl=` asset marker, so Next has no deployment identity with which to detect the stale client before the old action is submitted.

The current logout route behaved correctly:

```text
POST /logout -> 303 /login
Set-Cookie: asb_session=; Expires=...
Clear-Site-Data: "cache"
```

Using Mr. Pham's existing browser session, signing out from `/admin` landed on `/login`; browser Back landed on `/login?next=/admin`; his identity did not reappear. Before signing out, directly visiting `/` reproduced the actual student-shell leak and rendered `Mac Pham` and `phamma@esuhsd.org` beside student navigation.

### Admin page sweep as Pham

These pages loaded:

- `/admin`
- `/admin/signups`
- `/admin/hours`
- `/admin/hours?tab=staff`
- `/admin/students`
- `/admin/clubs`
- `/admin/calendar`
- `/admin/audit`
- `/admin/settings`

These pages failed at the database boundary:

```text
/admin/opportunities
opportunity_events select failed: Could not find the table 'public.opportunity_events' in the schema cache
digest: 786980916

/admin/triage
triage_history list failed: Could not find the table 'public.triage_history' in the schema cache
digest: 2750305543
```

The committed sources for those tables are:

- `supabase/migrations/0013_opportunity_events_and_series.sql`
- `supabase/migrations/0016_account_status_and_triage_history.sql`

Production is therefore missing at least those two schema changes. The migration directory also has repeated numeric prefixes (`0013`, `0014`, and `0015` each occur twice). Before pushing anything, the production migration ledger must be compared with the repo so a repair does not replay or skip an already-applied file.

## What changed in this workspace

### 1. Pham can no longer be removed by a stale environment allowlist

`src/lib/students.ts` now treats `phamma@esuhsd.org` as a required product owner and unions that address with configured admins. Production configuration can add admins without silently demoting Pham.

A regression test specifically sets `ADMIN_EMAILS=imjoshuahwang@gmail.com` (matching the broken production shape) and proves that Pham still derives to `admin`.

### 2. Staff/admin identities cannot enter the student shell

`src/app/(site)/layout.tsx` now redirects any authenticated staff/admin session to `/admin` before rendering `StudentShell`. A regression test proves both sides: staff redirects; a student continues normally.

### 3. Login pages now carry a deployment identity

`next.config.ts` sets `deploymentId` from Vercel's commit SHA. Next then stamps HTML and framework assets so a tab from an older deployment can be recognized and hard-refreshed instead of submitting an action ID that the new server cannot resolve.

Local production receipt:

```text
$ curl -sS -D - http://127.0.0.1:3100/login
HTTP/1.1 200 OK
Link: </_next/static/...woff2?dpl=codex-admin-auth-regression>; rel=preload; ...

$ grep deployment marker
data-dpl-id="codex-admin-auth-regression"
?dpl=codex-admin-auth-regression
```

## Verification receipts

Focused regressions:

```text
Test Files  2 passed (2)
Tests       12 passed (12)
Duration    1.20s
```

Full suite:

```text
Test Files  3 passed (3)
Tests       17 passed (17)
Duration    1.04s
```

Focused lint:

```text
$ npx eslint next.config.ts 'src/app/(site)/layout.tsx' 'src/app/(site)/__tests__/layout.test.ts' src/lib/students.ts src/lib/auth/__tests__/deriveRole.test.ts
[no output]
exit 0
```

Production-style build:

```text
$ DATA_BACKEND=mock VERCEL_GIT_COMMIT_SHA=codex-admin-auth-regression npm run build
Compiled successfully
Finished TypeScript
Generating static pages (52/52)
exit 0
```

## PR shipping review

### PR #15

Good intent: it reduced serial Admin reads and tried to restore Pham's role. The role fix was not tested against the real production configuration shape. Putting Pham only in a nullish fallback does nothing when `ADMIN_EMAILS` is already set. The PR also changed 20 files and carried large lockfile churn, yet had zero code reviews and only a Vercel deployment check. That made a production-specific environment bug easy to miss.

### PR #16

The POST/303 logout design is sound and the route test was useful. The schema compatibility work only covered a missing `accounts.status` column. It could not help pages that depend on entirely missing tables, and the PR report itself stated that migration `0016` still needed to be applied. Shipping that PR without a migration deployment gate meant the build could be green while Admin remained broken. It also did not test a stale pre-deploy login tab, the exact boundary where Next Server Action IDs fail.

Both PRs had zero reviews. Their Vercel signal proved that application code built/deployed; it did not prove authenticated Admin behavior or production schema compatibility.

## Remaining required production work

1. Merge and deploy the code changes in this workspace.
2. Grant access to the Supabase project used by `sthsasb.com` (or provide the project-ref, access token, and database password through the approved secret path).
3. Inspect the remote migration ledger, reconcile the duplicate local migration prefixes, and apply every pending migration—not only `0016`.
4. Re-run the authenticated live sweep, especially `/login` from an old tab, `/`, `/admin/opportunities`, and `/admin/triage`.
5. Add a production migration job/gate to the release workflow so future application builds cannot silently outrun the database.

No production database mutation was attempted, and no secret value was printed or committed.
