# Nightly Google Sheet mirror

Audience: whoever sets up the Google Cloud service account and wires the Vercel Cron
config. Mr. Pham gets two exports out of this build: an on-demand CSV (already shipped,
client-side — see `src/components/admin/csv.ts` / `export-csv-button.tsx`) and this one, a
full mirror of the dataset into one Google Sheet, refreshed automatically every night.

## The one thing to say to Mr. Pham before he touches the Sheet

**This mirror is one-way and overwrite-only.** Every tab is fully cleared and rewritten
from `db` on each run. Nothing he types into the Sheet is ever read back into the app —
if he edits a cell, corrects a name, or adds a row directly in Sheets, that change is
silently discarded on the next run (tonight, by default). The Sheet is a read-only window
onto the real data, not a second copy he can maintain. If he needs something changed, it
has to change on the site (or he tells an admin), never in the spreadsheet itself.

## What gets written

One spreadsheet (`SHEET_ID`), six tabs, each fully overwritten per run:

| Tab | Contents |
|---|---|
| `Opportunities` | Every opportunity, **including hidden ones** (draft/scheduled/archived — `includeHidden: true`), with live confirmed/waitlist/spots-left counts. |
| `Signups` | Every signup for every opportunity, with the derived `slot` (`confirmed`/`waitlist`) and `position` resolved — this is never stored, only computed, so it's resolved per opportunity at export time. |
| `Hours` | Every hours ledger entry for every known student (see below), oldest first. |
| `Clubs` | All submitted 2026-27 club registration forms. |
| `AuditLog` | Up to the most recent 2000 audit events (admin actions: opportunity edits, signup removals, hours adjustments, etc.). |
| `Summary` | One row: export timestamp (ISO, UTC) and counts for every other tab, plus the current top earner and class average from the leaderboard. |

"Every known student" for the Hours tab comes from `db.listStudents()`, which already
covers both people who signed up for something *and* people who only ever got an
`admin_manual` hours grant with no signup at all — so a manual correction Mr. Pham makes
in the admin dashboard shows up here even if that student never used the signup flow.

All dates are written as full ISO 8601 UTC strings (`2026-08-24T23:59:00.000Z`), and every
value is written with the Sheets API's `RAW` input mode — **not** `USER_ENTERED`.
`USER_ENTERED` runs values through Sheets' input parser, which reformats/reinterprets
things that look like dates or numbers (locale reinterpretation, dropped leading zeros,
"2/1" silently becoming a date). `RAW` stores exactly the string this app sends, so a
timestamp in the Sheet is guaranteed to match the timestamp in the app, byte for byte.

## What this is not

- Not a two-way sync. See above.
- Not incremental — every run rewrites every tab from scratch. Cheap at this data volume
  (a few hundred rows across all tabs today); if the school grows into thousands of rows
  a smarter diff-based update would be worth it, but isn't now.
- Not a backup system. It's a convenience view for one person who trusts spreadsheets
  over a web dashboard. Supabase (once wired up) is the actual source of truth.

## One-time setup: the Google side

1. **Create a Google Cloud project** (or reuse an existing one) and enable the **Google
   Sheets API** for it.
2. **Create a service account** (IAM & Admin → Service Accounts → Create). No particular
   role is needed at the project/IAM level — access is granted per-Sheet in step 4, not
   via IAM roles.
3. **Create a JSON key** for that service account and download it. It contains
   `client_email` and `private_key` — those map directly to the two env vars below.
4. **Create the Google Sheet** Mr. Pham will use, then **share it with the service
   account's `client_email` as Editor** (Share → paste the `...@...iam.gserviceaccount.com`
   address → Editor, not Viewer — the export needs to create tabs and write cells). This
   step is the one that's easy to forget and the one every write will fail on (`403`) if
   it's skipped.
5. Grab the **spreadsheet id** out of the Sheet's URL:
   `https://docs.google.com/spreadsheets/d/`**`<THIS_PART>`**`/edit` — that's `SHEET_ID`.

## Env vars

Add to `.env.local` for local testing, and to the real environment (Vercel project
settings) for production. `.env.example` already lists these three under "Google Sheet
nightly export":

```
GOOGLE_SERVICE_ACCOUNT_EMAIL=your-service-account@your-project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIEvQ...\n-----END PRIVATE KEY-----\n"
SHEET_ID=1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789
```

`GOOGLE_PRIVATE_KEY` needs its real newlines escaped as literal `\n` when it's stored as a
single-line env value (this is how Vercel's env var UI and most `.env` files require it).
`src/lib/sheetexport/google.ts` un-escapes them back to real newlines before handing the
key to `node:crypto`, so paste the key as one line with `\n` in place of line breaks —
don't try to paste a multi-line PEM block directly into a single-line env field.

One more var, for the cron trigger specifically:

```
EXPORT_CRON_SECRET=<any long random string>
```

If this is unset, the cron-secret auth path is disabled entirely (see Auth below) — the
route still works for a signed-in admin clicking a button, it just can't be triggered by
an unauthenticated scheduled job.

## The route

`POST /api/export` — runs the full export right now. `GET /api/export` — returns
`{ "lastRun": <ExportResult|null> }` from the last time POST ran on the current server
instance (module-level variable, not persisted — resets on cold start/redeploy; fine for
v1 since Vercel Cron keeps its own invocation history as the durable record).

### Auth

Either of:

- A signed-in **admin** session (`getSession()` from `src/lib/auth`, `isAdmin: true`) —
  covers a human clicking an "export now" button in the admin dashboard.
- Header `x-export-secret: <EXPORT_CRON_SECRET>` — covers Vercel Cron, which has no
  browser session to send.

If `EXPORT_CRON_SECRET` is unset and there's no admin session, the route returns **503**
(not configured) rather than ever falling open. A present-but-wrong secret, or a
non-admin session with no secret, returns **401**/**403**. This mirrors the same
never-allow-all rule the Gatsby bridge uses (`src/app/api/gatsby/_lib/auth.ts`).

```bash
# Manually trigger, as the cron job would:
curl -s -X POST https://sthsasb.com/api/export \
  -H "x-export-secret: $EXPORT_CRON_SECRET"
```

### Response shape

```json
{
  "ok": true,
  "startedAt": "2026-08-24T14:00:00.000Z",
  "finishedAt": "2026-08-24T14:00:04.123Z",
  "tabs": [
    { "tab": "Opportunities", "ok": true, "rows": 7 },
    { "tab": "Signups", "ok": true, "rows": 23 },
    { "tab": "Hours", "ok": true, "rows": 18 },
    { "tab": "Clubs", "ok": true, "rows": 12 },
    { "tab": "AuditLog", "ok": true, "rows": 41 },
    { "tab": "Summary", "ok": true, "rows": 1 }
  ]
}
```

`ok` at the top level is `true` only if every tab wrote successfully. HTTP status is
**200** when every tab succeeded, **207** (Multi-Status) when some tabs failed and some
didn't, **500** only if `runFullExport()` itself threw before producing any per-tab
result at all (e.g. it couldn't even reach `ensureTabs`). A tab that fails carries its own
`error` string instead of `ok: true` — **a write failure is never silent or swallowed**;
the failing tab(s) are named explicitly and every other tab still gets attempted (a bad
`Hours` write, say, does not stop `Clubs` or `AuditLog` from writing).

## Vercel Cron config (for whoever wires up deployment — not applied by this change)

This build intentionally does **not** create or edit `vercel.json` — that's the
orchestrator's call once the routes above land. For reference, the snippet that wires this
route to run nightly is:

```json
{
  "crons": [
    {
      "path": "/api/export",
      "schedule": "0 6 * * *"
    }
  ]
}
```

That's `06:00 America/Los_Angeles` — Vercel Cron schedules run in UTC, and Pacific time is
UTC-7 (PDT) or UTC-8 (PST) depending on the date, so the literal cron expression needs to
be `0 13 * * *` (PDT, roughly March–November) or `0 14 * * *` (PST, roughly
November–March) rather than `0 6 * * *` verbatim — Vercel Cron has no timezone field to
set this in directly. Whoever applies this should either pick the expression that matches
the season at deploy time and accept a 1-hour drift across the DST boundary twice a year,
or add a small scheduled-function wrapper that computes the right UTC hour for "6am
Pacific" per day and calls this route — out of scope for this change, flagging it here so
it isn't a surprise later.

**Vercel Cron GET-only note:** Vercel Cron sends a **GET** request to the configured path,
not POST. `GET /api/export` today only returns `{ lastRun }` — it does **not** trigger a
run. Whichever way this gets wired up, one of two things needs to happen before the cron
config above actually does anything:

1. Have the cron hit a thin route that internally calls `runFullExport()` on GET (e.g. a
   dedicated `/api/export/cron` that only accepts GET + the secret header and just calls
   the same `runFullExport()` this route uses), or
2. Extend this route's `GET` handler to also trigger a run when authenticated via the
   cron secret specifically (leaving admin-session GETs as status-only).

This file stops short of picking one, since it touches route behavior beyond
`src/app/api/export/**`'s current shape and the orchestrator may want the same decision
applied consistently with how other cron-triggered work in this app is (or will be)
structured. Whoever wires the Vercel Cron entry should resolve this first — as written
today, a cron job pointed at `POST /api/export` needs Vercel Cron configured to send POST
(check current Vercel docs/dashboard for whether a custom method is supported for cron
invocations at the time this is applied), or one of the two options above.

## What was and wasn't verified

Verified: the file itself compiles and type-checks cleanly against the shared `DataAPI`
and `types.ts` contracts (`npx tsc --noEmit` across the whole project, zero errors) and
passes lint. The row-building logic was traced by hand against `src/lib/data/mock.ts`'s
seed data and every field in `src/lib/types.ts`.

**Not verified: an actual live call to the Google Sheets API.** That needs a real service
account, a real shared Sheet, and real env vars, none of which exist in this build
environment — this agent's job was the code and the setup doc, not provisioning Google
Cloud credentials. Before relying on this in production, run the manual `curl` above
once against a real `SHEET_ID` and confirm the six tabs appear with the right headers and
row counts, and that a value that looks like a date or a phone number (e.g. `"on file"` in
the Clubs tab, or a `startsAt` timestamp) lands in the Sheet exactly as sent rather than
reformatted — that's the `RAW`-vs-`USER_ENTERED` behavior this doc calls out above, and
the one thing that's easy to get quietly wrong.
