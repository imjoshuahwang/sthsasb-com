# newjeans.md — Admin snappy-loading fix: bounded wave plan

> Plan-mode note: this file is being drafted here because plan mode only allows edits
> to this path. On approval, this exact content gets written out to `newjeans.md` and
> execution follows the waves below.

## Context

Admin section feels slow. Three parallel Explore passes confirmed: no CPU-bound code
anywhere (Rust rewrite would fix nothing — this is a Next.js CRUD dashboard, purely
I/O-bound on Supabase). Real cause: `src/lib/data/supabase.ts` has zero caching, so
every admin nav re-runs live queries — worst case `listStudents()` does 3 full table
reads + an in-memory join, called fresh from the dashboard, `/admin/students`, and
`/admin/hours` on every visit — plus pages block on all data before rendering
anything (no `<Suspense>`, one generic loading skeleton for the whole `/admin` tree),
plus `getSession()` re-verifies the session cookie 2-3x per request.

Fix: add caching (mirroring the pattern already proven on the public side), stream
per-page loading states, dedupe the session check, drop two dead dependencies.

## Wave structure

Two execution waves, capped at 4 concurrent subagents each (standing orchestration
rule), plus a final verification pass. Wave 1 is the chokepoint — `admin-cache.ts` is
a new shared file every Wave 2 agent imports from, so Wave 2 does not start until
Wave 1's cache work order is verified. The other 3 Wave 1 slots are fully independent
of the cache work and of each other, so they ride along in the same wave for
throughput, not because they're related.

---

### WAVE 1 — chokepoint + independent items (4 parallel agents, disjoint files)

**1A — Admin cache layer (blocks all of Wave 2 — verify before proceeding)**
- Scope: create `src/lib/data/admin-cache.ts` mirroring the existing
  `src/lib/data/public-cache.ts` pattern (`unstable_cache`, tag-based). Export:
  `getCachedRosterHours()` (folds `listStudents()` + `getHoursForEmails()` into one
  15s-cached, zero-arg call tagged `admin-roster`), `getCachedRoster()` (roster only,
  same tag), `getCachedTriageCards()` (tag `admin-triage`), `getCachedAudit(limit)`
  (tag `admin-audit`), and `revalidateAdminRoster()` / `revalidateAdminTriage()` /
  `revalidateAdminAudit()` using `revalidateTag`.
- Then wire the revalidate calls into every mutation that touches that data,
  **alongside** (not replacing) the existing `revalidatePath(...)` calls:
  `src/app/admin/hours/actions.ts`, `src/app/admin/signups/actions.ts`,
  `src/app/admin/actions.ts`, `src/app/admin/import/actions.ts`.
- May touch: `src/lib/data/admin-cache.ts` (new), the 4 action files listed above.
- May NOT touch: any `page.tsx`, `src/lib/data/supabase.ts`, `src/lib/auth/*`.
- Done when: cache functions exist and compile; every action that mutates
  roster/hours/triage/audit data calls the matching `revalidate*` helper.
- Verify: `npm run build` passes. Manual check — edit hours for a student via the
  admin UI, confirm `getCachedRosterHours()`'s tag is busted immediately (add a
  temporary console.log or check via the running dev server that a refetch happens),
  not stale for 15s.
- Report to: `.context/wave1-1a-report.md` — done/blocked, what was verified, any
  deviation from spec.

**1B — Session cache dedup**
- Scope: wrap `getSession()` in `src/lib/auth/index.ts` with React's `cache()`. No
  call-site changes anywhere.
- May touch: `src/lib/auth/index.ts` only.
- May NOT touch: anything else.
- Done when: `getSession` is wrapped in `cache(...)`, signature/return type unchanged.
- Verify: `npm run build` passes; log in as admin and confirm session still resolves
  correctly (no regression in auth-gated pages).
- Report to: `.context/wave1-1b-report.md`.

**1C — Drop unused ag-grid deps**
- Scope: remove `ag-grid-community` and `ag-grid-react` from `package.json`
  (confirmed zero imports anywhere in `src`), update the lockfile.
- May touch: `package.json`, lockfile.
- May NOT touch: any source file.
- Done when: deps removed, install succeeds.
- Verify: `npm run build` passes.
- Report to: `.context/wave1-1c-report.md`.

**1D — Extract seed label constant**
- Scope: `src/lib/data/seed/roster.ts` (1205 lines of seed data) is imported by two
  client components only for `HISTORICAL_HOURS_LABEL`. Move that constant to a new
  `src/lib/data/seed/labels.ts` (single export, no other content). Update the two
  importers: `src/components/admin/hours-sheet.tsx`,
  `src/app/admin/students/[email]/student-hours-panel.tsx`. Add `import "server-only"`
  to the top of `roster.ts` so any future accidental client import fails the build
  instead of silently bloating the bundle.
- May touch: `src/lib/data/seed/roster.ts`, new `src/lib/data/seed/labels.ts`,
  `src/components/admin/hours-sheet.tsx`, `src/app/admin/students/[email]/student-hours-panel.tsx`.
- May NOT touch: any other file.
- Done when: both client components import the constant from `labels.ts`, `roster.ts`
  is server-only-guarded, build passes.
- Verify: `npm run build` passes (this will fail loudly if the server-only guard is
  violated somewhere unexpected — treat that as a real finding, not a bug in the task).
- Report to: `.context/wave1-1d-report.md`.

**Wave 1 gate:** orchestrator reads all 4 report files. 1A must show verified/done
before Wave 2 starts. 1B/1C/1D are independent — if one is blocked, Wave 2 proceeds
without waiting on it.

---

### WAVE 2 — page wiring (4 parallel agents, disjoint files, depends on 1A)

Each agent: swap direct `db.*` calls for the Wave-1 cached equivalents, remove
`force-dynamic` where applicable, add/update that page's `loading.tsx`.

**2A — Dashboard**
- Scope: `src/app/admin/page.tsx` — replace `db.listStudents()` →
  `getCachedRoster()`, `db.listTriageCards()` → `getCachedTriageCards()`,
  `db.leaderboard()` → `getCachedPublicLeaderboard()` (reuse the existing public
  cache entry, do not create a new one), `db.listAudit(8)` → `getCachedAudit(8)`,
  `db.listAnnouncements({ activeOnly: true })` → `getCachedActiveAnnouncements()` if
  present, else leave direct. Leave `db.listOpportunities({ includeHidden: true })`
  direct (not part of this pass). Remove `export const dynamic = "force-dynamic"`.
  Add internal `<Suspense>` boundaries around the independent panel sections so the
  header paints before the panels resolve. Tailor `src/app/admin/loading.tsx`
  (already exists) to match the dashboard's actual layout instead of a generic
  skeleton.
- May touch: `src/app/admin/page.tsx`, `src/app/admin/loading.tsx`.
- May NOT touch: any other admin page, `admin-cache.ts` itself.
- Done when: page compiles, uses cached reads, streams panels.
- Verify: `npm run build`; in the browser, navigate to `/admin` and confirm the
  shell/header appears before the panels finish loading (throttle network if needed
  to see it clearly).
- Report to: `.context/wave2-2a-report.md`.

**2B — Students list**
- Scope: `src/app/admin/students/page.tsx` — `db.listStudents()` →
  `getCachedRoster()`. Add `src/app/admin/students/loading.tsx` (new, skeleton
  matching this page's table layout).
- May touch: `src/app/admin/students/page.tsx`, new
  `src/app/admin/students/loading.tsx`.
- Done when: page compiles, uses cached read, loading skeleton renders on nav.
- Verify: `npm run build`; click into `/admin/students` from another admin page and
  confirm a tailored skeleton shows immediately.
- Report to: `.context/wave2-2b-report.md`.

**2C — Hours**
- Scope: `src/app/admin/hours/page.tsx` — replace the `db.listStudents()` +
  `db.getHoursForEmails(...)` pair with the single `getCachedRosterHours()` call;
  adjust the destructure to match whatever return shape 1A produced (check
  `admin-cache.ts` for the actual shape — tuple vs `{ roster, hours }`). Add
  `src/app/admin/hours/loading.tsx` (new).
- May touch: `src/app/admin/hours/page.tsx`, new `src/app/admin/hours/loading.tsx`.
- Done when: page compiles, single cached call replaces the old pair.
- Verify: `npm run build`; edit a student's hours, confirm `/admin/hours` AND
  `/admin/students` both reflect the change immediately (proves the shared cache tag
  works end-to-end, not just per-page).
- Report to: `.context/wave2-2c-report.md`.

**2D — Triage**
- Scope: `src/app/admin/triage/page.tsx` — `db.listTriageCards()` →
  `getCachedTriageCards()`. Leave `db.listClubForms()` direct (not part of this
  pass). Remove `export const dynamic = "force-dynamic"`. Add
  `src/app/admin/triage/loading.tsx` (new).
- May touch: `src/app/admin/triage/page.tsx`, new `src/app/admin/triage/loading.tsx`.
- Done when: page compiles, uses cached read, force-dynamic removed.
- Verify: `npm run build`; resolve a triage card, confirm the list updates
  immediately (not stale for 15s) — this is the regression check for removing
  force-dynamic.
- Report to: `.context/wave2-2d-report.md`.

**Wave 2 gate:** orchestrator reads all 4 report files before declaring done.

---

### FINAL — integration verification (orchestrator, not a subagent)

- `npm run build` clean from a fresh checkout of all wave changes together.
- Click through `/admin` → `/admin/students` → `/admin/hours` → `/admin/triage` in
  the browser; confirm each nav shows an immediate tailored skeleton and fills in
  fast — this is the actual "does it feel snappy" check per how Josh evaluates work
  (by using the app, not reading the diff).
- Spot-check one mutation end to end (e.g. adjust hours) and confirm the change is
  visible across all pages that share its cache tag within the same interaction, not
  after a delay.

## Explicitly out of scope for this plan

- Rust rewrite — ruled out, no compute-bound work exists in this codebase.
- Narrowing the `AdminExperience` client-component wrapper — affects bundle size,
  not request latency (server children still render server-side inside a client
  wrapper), so it doesn't address the reported slowness. Separate follow-up.
- `select("*")` column-trimming in `supabase.ts` and Suspense boundaries on the
  remaining ~9 non-hot-path admin pages — lower priority, revisit only if still slow
  after this plan lands.

## Critical files touched across both waves

- `src/lib/data/admin-cache.ts` (new, Wave 1)
- `src/app/admin/hours/actions.ts`, `signups/actions.ts`, `actions.ts`, `import/actions.ts` (Wave 1)
- `src/lib/auth/index.ts` (Wave 1)
- `package.json` + lockfile (Wave 1)
- `src/lib/data/seed/roster.ts`, new `seed/labels.ts`, 2 client components (Wave 1)
- `src/app/admin/page.tsx` + `loading.tsx` (Wave 2)
- `src/app/admin/students/page.tsx` + new `loading.tsx` (Wave 2)
- `src/app/admin/hours/page.tsx` + new `loading.tsx` (Wave 2)
- `src/app/admin/triage/page.tsx` + new `loading.tsx` (Wave 2)

---

## EXECUTION RECORD — 2026-09-01

Executed directly (single agent, sequential) rather than as 4+4 parallel subagents.
The wave structure existed to keep concurrent agents off each other's files; running
sequentially makes that moot and costs less. File scopes and done-conditions were
followed as written. Per-wave report files were folded into
`.context/newjeans-execution-report.md`.

All 8 work orders landed. Deviations and findings:

- **1A** — shipped as specified. `getCachedRosterHours()` returns
  `{ roster, hours: [email, {entries,total}][] }`, not a `Map`: `unstable_cache`
  serializes its value and a Map does not survive the round trip. Callers do
  `new Map(hours)`. Roster comes back already filtered of super-admins.
  `admin/actions.ts` got the tag sweep inside its existing `revalidateAdmin()`
  helper rather than at each of the 8 call sites, matching that file's blanket
  `revalidatePath` granularity.
- **1B** — shipped as specified.
- **1C** — shipped as specified.
- **1D** — shipped, but the premise was wrong. The plan said two client importers;
  there are three (`historical-badge.tsx` was missed). More importantly, the seed
  roster was **already absent** from the client bundle before this change — the
  bundler tree-shakes the unused arrays when only the string constant is imported.
  Measured both ways: `.next/static` is 2.4M with and without the change, zero
  matches for a seed-only email in either. This task bought a `server-only` guard
  against a future regression, not a bundle win. See "Verified" below.
- **2A–2D** — shipped as specified. `/admin/page.tsx` was restructured so the page
  component is synchronous and each data-backed section is its own async child
  behind `<Suspense>`.

### Verified (not asserted)

Against a running dev server, logged in as an admin:

- **Read dedup:** 6 admin page loads (3× /admin/students, 3× /admin/hours) in one
  burst triggered **1** underlying DB read. Before: 9 table sweeps.
- **Streaming:** with a 3s delay injected into one dashboard panel, shell + panel
  chrome painted at **0.04s**, the slow panel filled at **3.01s**. Previously the
  whole page blocked for 3.01s before the first byte.
- **Skeletons:** with a 4s delay injected into /admin/students, the tailored
  skeleton was in the stream at **0.03s**, real rows at **4.03s**.
- **Mutation freshness:** +2.5h for Casey Nguyen via the admin UI → 9.5h became 12h
  on /admin/hours, /admin/students, and the dashboard leaderboard immediately
  (~3s later, far inside the 15s TTL). All four cache entries showed a refetch.
- **force-dynamic removal regression:** resolved one attendance triage card →
  count dropped 15 → 14 on /admin/triage and the dashboard on the next load.
- **Bundle:** seed roster absent from `.next/static` (0 matches), present in
  `.next/server` (6). Same before the change — see 1D above.
- Build, `tsc --noEmit`, `eslint src`, and `tests/auth-redirect.test.mjs` all clean.
  No console errors across the full admin walk.

### Known gap

`/admin/loading.tsx` is now dashboard-shaped per 2A. It is still the default
boundary for the ~9 admin routes that have no `loading.tsx` of their own
(opportunities, signups, clubs, audit, calendar, settings, import, gatsby,
students/[email]) — those now show a dashboard-shaped skeleton. The plan defers
Suspense work on those pages; giving each a tailored `loading.tsx` would close this.
