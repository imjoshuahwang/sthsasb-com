# Google integration removal report

## Outcome

Removed Google-hosted integrations from the application. No user role can now
open the old Drive shortcut, attach a Drive URL to paperwork, trigger the
Google Sheet export, or build/share a Google Slides deck from the admin app.

## Changes

- Removed the admin dashboard Slides button and its server action.
- Removed `/api/export` and the Google service-account, Sheets-export, and
  Slides client code.
- Removed daily Slides and Sheet-export setup documentation and environment
  variables.
- Removed `driveUrl` from the paperwork type, Gatsby management schema, data
  adapters, and generated OpenAPI contract.
- Added `supabase/migrations/0012_remove_paperwork_drive_url.sql` to drop the
  legacy `paperwork_items.drive_url` column in existing databases.
- Updated Gatsby context and integration documentation so it no longer directs
  anyone to external Drive files.

Archival ASB research and historical planning files still mention the real
organization's former Google systems; they are not application integrations and
were left unchanged.

## Verification receipts

```text
$ npm install --ignore-scripts
added 622 packages, and audited 623 packages in 5s
found 0 vulnerabilities

$ npx eslint src/app/admin/import/page.tsx src/app/admin/page.tsx \
    src/app/api/gatsby/manage/_lib/actions.ts \
    src/app/api/gatsby/openapi.json/route.ts src/lib/data/index.ts \
    src/lib/data/supabase.ts src/lib/gatsby/school-context.ts src/lib/types.ts
# exit 0; no output

$ npx tsc --noEmit
# exit 0; no output

$ npm run build
# exit 0; Next.js 16.3.2 compiled, typechecked, and generated 45 pages
# route table contains no /api/export route or admin slide action

$ git diff --check
# exit 0

$ find src README.md .env.example docs/gatsby-integration.md -type f -print0 \
    | xargs -0 grep -nHiE \
      'google[ _-]?drive|STHS_GOOGLE_DRIVE|driveUrl|drive_url|SLIDES_|SHEET_ID|GOOGLE_SERVICE_ACCOUNT|EXPORT_CRON_SECRET|SlidesButton|runFullExport|buildTodaysDeck|Integrations'
# exit 1; no matches
```

The repository has no `VERSION` or `CHANGELOG.md`; the existing `package.json`
version is `0.1.0`. No application test runner is configured in this checkout.

The repository-wide `npm run lint` remains blocked by 880 pre-existing errors
in the tracked `.claude/skills/gstack` tree. Focused lint over all changed
application files passed.

The removal is committed on the `remove-google-drive` branch. No deployment
was performed.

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
