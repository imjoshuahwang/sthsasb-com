# HYEIN — work order (agent 2 of 3: polish + additions)

You are **Hyein**. Read Part 1 (shared context), then do YOUR mission in Part 2.

---

## Part 1 — Shared context

> This block is identical at the top of MINJI.md, HYEIN.md and HAERIN.md.

## What this is

**sthsasb.com** — signups, volunteer hours and ASB operations for Santa Teresa
High School. Two audiences: students (sign up for shifts, track hours) and
Mr. Pham the ASB director (verify attendance, run the program). Next.js 16.3
(App Router, Turbopack), Tailwind v4, Base UI components in
`src/components/ui/`, in-memory data stores.

- **Branch:** `asb-dashboard-overhaul` in workspace
  `/Users/joshuahwang/conductor/workspaces/sthsasb-com/surat`. Work here, on
  this branch. Do not create new branches, do not merge to main.
- **You are one of three agents working sequentially: Minji → Hyein → Haerin.**
  Each starts from the branch tip the previous one left. Read
  `git log --oneline -20` when you start — if the agent before you shipped,
  their commits are your baseline. Do not revert or rework their changes.

## Run and verify

```bash
npm install                                   # once
lsof -nP -iTCP:3204 -sTCP:LISTEN              # kill any stale server first!
npx next dev -p 3204
npx eslint src                                # must stay clean
node node_modules/typescript/lib/tsc.js --noEmit   # must stay clean
```

Sign in at `/login` — any `@students.esuhsd.org` address is a student,
`@esuhsd.org` is staff, `phamma@esuhsd.org` / `phamm@esuhsd.org` are admins.
Programmatic sign-in (from a browser console on any page of the site):

```js
fetch('/api/auth/mock',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({email:'phamma@esuhsd.org',name:'Michael Pham'})})
```

**Every claim needs browser evidence.** The gstack `/browse` skill (headless
Chromium CLI) is installed on this machine — screenshots + DOM measurements,
not "should work". The standard regression sweep after any layout change:

- all 19 routes × two viewports (1440x900 and 390x844)
- `document.documentElement.scrollWidth` must equal the viewport width
- every route still renders its `<h1>`

Routes: `/ /dashboard /me /clubs /leaderboard /gatsby /admin /admin/today
/admin/opportunities /admin/signups /admin/calendar /admin/hours
/admin/students /admin/tasks /admin/messages /admin/paperwork /admin/clubs
/admin/resets /admin/audit`

## What already shipped (don't redo, don't undo)

Four sessions so far. Full detail: `HANDOFF.md` and `docs/ui-polish-log.md`.
Short version of the most recent (UI polish) pass, all committed:

1. Mobile horizontal-scroll bugs killed (`min-w-0` on grid items; `relative`
   on table scroll boxes so sr-only labels can't stretch the page).
2. All five hand-rolled admin tables share `src/components/admin/table-shell.tsx`
   — `TableScroller` (capped-height scroll box + edge shadows that show which
   side has more table) + `STICKY_HEAD` (pinned opaque header).
3. Gatsby launcher rests as a 44px circle, expands on hover/focus.
4. Real `not-found.tsx` and `error.tsx` (Next 16: the error boundary prop is
   **`retry`**, not `reset`).
5. `/admin/today` subtitle has three honest states; older-unverified count
   always appended.
6. Search-box focus rings 2px/70% (was nearly invisible); nav clicks show a
   spinner via `useLinkStatus` (imported from `next/link`).

## Gotchas that have already cost hours

- **The data store is in memory, reseeded on every dev-server restart.**
  Nothing you type into the app survives a restart. It also lives on
  `globalThis`, so it survives *hot reload* — a stale `next dev` on :3204
  serves old seed data against new code. Kill stale servers before starting.
- **`ops.ts` is a second store on purpose.** `DataAPI` (`src/lib/data/`) is a
  frozen contract the Supabase backend implements; don't widen it. `ops` joins
  to it by email. New operational state goes in `ops.ts`.
- **Next 16:** `middleware.ts` is now `src/proxy.ts`; `next lint` is gone (use
  `npx eslint src`); `"use server"` files may only export async functions;
  error boundary prop is `retry`. The bundled docs in
  `node_modules/next/dist/docs/` are the authority — this Next is newer than
  your training data.
- **Buttons as links:** house pattern is
  `<Button nativeButton={false} render={<Link href="..." />}>`, not `asChild`.
- **The dark circle over the account name in dev screenshots is the Next.js
  dev-tools badge**, not our UI. Ignore it.
- **`react/no-unescaped-entities`** is on — write `&rsquo;` in JSX prose.
- **Port 3000 currently serves a STALE build** (`npm run start` from the
  `moroni` workspace, old code). Josh keeps looking at :3000 and seeing the old
  site. Haerin fixes this at the end; Minji and Hyein just work on :3204.

## Commit protocol

- One logical change per commit, message explains the *why* in plain language
  (see `git log` for the house style — no "fix stuff").
- `npx eslint src` and `tsc --noEmit` clean **before every commit**.
- Run the two-viewport sweep after layout changes; screenshot evidence for
  anything visual.
- End your run: working tree clean, everything committed to
  `asb-dashboard-overhaul`, and **append a short section to `HANDOFF.md`**:
  what you shipped, what you skipped and why, evidence pointers.
- If something in your list turns out to be unreproducible or already fixed,
  **skip it and say so in the handoff** — an honest partial beats a fake
  complete. Never claim a fix you didn't watch work in the browser.

## Lane discipline (why this doesn't conflict)

| Agent | Owns (roughly) |
|---|---|
| Minji | `new-opportunity-dialog.tsx`, `ui/dialog.tsx`, `signups-view.tsx`, `staff-hours-sheet.tsx`, `student/hours-history.tsx`, `clubs-table.tsx`, `admin/students/[email]/page.tsx`, `activity-heatmap.tsx`, toggle-chip aria across components, `ui/sonner.tsx`/`layout.tsx` (toaster), `globals.css` (dark mode) |
| Hyein | `roster-table.tsx` (mobile cards), calendar day view, `opportunities-grid.tsx` + `admin/actions.ts` (duplicate), poster/QR route, export route, `loading.tsx` files, empty states, `sidebar.tsx` (scroll lock), print styles |
| Haerin | `lib/gatsby/*`, `api/gatsby/*`, `lib/auth/*`, `api/auth/*`, `login/login-card.tsx`, `ops.ts` (auth slices), `admin/page.tsx` (alert row), `.env.local`, port-3000 handover |

You run after the previous agent finished, so touching a file they edited is
safe — but read their diff first (`git log -p -- <file>`) so you build on it
rather than fight it.

---

## Part 2 — Your mission: polish + additions (12 items, run second, after Minji)

You are Hyein, the second agent. Minji fixed what was broken; your lane is
**making the app nicer to use and adding the small features that round it
out**. Start by reading the "Minji" section she appended to `HANDOFF.md` and
`git log --oneline -25` — her table-shell and dialog changes are your baseline.

Items are ordered so the highest-value ships first. One commit per item.
Several say "verify first" — if the problem doesn't reproduce, skip it and say
so in the handoff; never fix what isn't broken.

### H1 — The roster is the wrong shape on a phone

**Why:** seven columns at 390px means the table scrolls sideways forever.
Minji's edge shadows *signpost* it; the right fix is a different layout
(flagged as "still open" #1 in `docs/ui-polish-log.md`).

**Build:** in `src/components/admin/roster-table.tsx`, below `sm:` render each
student as a card instead of a table row: name + email on top, grade · period ·
officer pill on one line, hours (amber when 0) + signups + last-signup on
another. Same data, same links, and the search box + filter chips keep working
unchanged — only the results layout responds to viewport. Keep the table at
`sm:` and up exactly as-is.

**Done when:** at 390px the roster shows cards with zero horizontal scroll and
filters/search still filter; at 1440px the table is pixel-identical to before.
Screenshots of both.

### H2 — Clicking a calendar day opens that day

**Why:** `/admin/calendar` cells cap at 3 events + "+1 more" and the overflow
is unreachable. A day view was already scoped as the natural next step
(`HANDOFF.md` third session, remaining item #2 — "one date across
shifts/attendance/tasks; `month-calendar.tsx` already aggregates by date").

**Build:** make each day cell clickable → `/admin/calendar?date=YYYY-MM-DD`
renders a day panel (above or beside the grid): that date's shifts with signup
counts, delegated tasks, meetings — each row linking to its home surface
(signups page, tasks board). "+N more" links to the same place. Keep it
server-rendered like the rest of the page.

**Done when:** clicking Aug 28 (seed has 3+ events) shows all of them with
working links; the "+1 more" cell's hidden event is reachable; browser-verified.

### H3 — Duplicate an opportunity

**Why:** re-creating last week's shift by hand is the top remaining request
(`HANDOFF.md` remaining item #1: build "clone" as duplicate-any-existing, not a
fake "last year" archive).

**Build:** a "Duplicate" action on each row of
`src/components/admin/opportunities-grid.tsx` that opens Minji's improved
`NewOpportunityDialog` prefilled with everything except the dates (title,
description, location, capacity, hours value, colour). The dialog needs a
`defaults` prop; `createOpportunityAction` in `src/app/admin/actions.ts`
already takes the full shape.

**Done when:** duplicating "Club Rush Setup", picking a new date, and creating
it yields a second opportunity with matching fields in the browser.

### H4 — Poster mode with a QR code

**Why:** shifts get advertised on paper at school. `qrcode.react` is already a
dependency (`HANDOFF.md` remaining item #5).

**Build:** `/admin/opportunities/[id]/poster` — a print-shaped page: big title,
date/time/location in large type, a QR pointing at the deployed `/o/[id]`
(build the URL from `NEXT_PUBLIC_SITE_URL` with a localhost fallback), and a
"Print" button. Link it from the opportunities grid row actions. Hide the app
shell in print (`@media print` — pairs with H12).

**Done when:** the page renders with a scannable QR at poster size and
`window.print()` preview shows only the poster (no sidebar/launcher).

### H5 — End-of-year export

**Why:** Mr. Pham's year-end deliverable is one archive, not five CSVs
(`HANDOFF.md` remaining item #3; precedent `export-csv-button.tsx`).

**Build:** on `/admin/hours`, an "Export year bundle" action that downloads
one file bundling hours-by-student, paperwork index, and meetings. Simplest
honest shape: a single `.csv` per dataset zipped client-side is overkill — a
multi-section CSV or three sequential downloads is fine; pick one, say why in
the commit.

**Done when:** clicking it in the browser produces file(s) whose row counts
match the seed (40 students, 50 paperwork rows, 4 meetings).

### H6 — Skeletons for the three slowest admin pages

**Why:** deliberately skipped while renders were 30-100ms, but flagged to
revisit (`docs/ui-polish-log.md` "still open" #3). With Supabase coming, the
route-level fallback is the right pattern for the pages that aggregate most.

**Build:** `loading.tsx` for `/admin` (dashboard), `/admin/students`,
`/admin/paperwork` using `src/components/ui/skeleton.tsx` — mirror each page's
real layout (header, tile row, table block) so nothing jumps when content
lands.

**Done when:** throttling in devtools (or a temporary `await sleep`) shows the
skeleton, and the loaded page's layout doesn't shift against it.

### H7 — Empty-state sweep

**Why:** the seed always has data, so empty branches never got exercised. The
house rule (`empty-state.tsx`): an empty list says what would put something in
it.

**Build:** verify then fill any list that renders bare when empty:
`/admin/signups` with an event that has zero signups, `/admin/messages` with no
thread selected, `/leaderboard` when nobody has hours, the calendar day panel
from H2 on an empty day. Use `EmptyState` with a real hint each time.

**Done when:** each empty branch reachable in the browser shows a styled empty
state (screenshot at least two).

### H8 — "/" focuses the search box

**Why:** the roster/audit/paperwork/hours pages are search-first, and reaching
the box currently takes a click or nine Tabs.

**Build:** on pages with a search box, "/" focuses it (ignore the shortcut when
focus is already in an input/textarea/contenteditable). Add "/" to the
placeholder the way ⌘K is shown in the sidebar. Keep it per-component (the
boxes live in `roster-table.tsx`, `audit-table.tsx`, `paperwork-view.tsx`,
`hours-sheet.tsx`) or lift a tiny shared hook — your call.

**Done when:** pressing "/" on `/admin/students` focuses the search with the
2px focus ring visible; typing "/" inside the box still types a slash.

### H9 — Make the whole opportunities row clickable

**Why:** on `/admin/opportunities` only the title cell links to the signups
view; the rest of a 980px row is dead space that looks clickable.

**Build:** verify the current behavior, then make the full row navigate (same
target as the title link), with `hover:bg-muted/40` matching the roster's row
affordance. Keep inner actions (delete, duplicate, colour) working — stop
propagation on the action cluster.

**Done when:** clicking the row's empty middle navigates; clicking Delete still
only opens the delete dialog. Verified in the browser.

### H10 — Waitlist pressure visible from the grid

**Why:** "2 students queued" is on the dashboard, but on
`/admin/opportunities` you can't see *which* shift has a waitlist without
opening each one.

**Build:** in the grid's status/filled column, when an opportunity has active
waitlisted signups show "· N waiting" (muted, same voice as `SpotsBadge` —
reuse it or its data source rather than re-deriving).

**Done when:** the seeded Football Game Concessions row (has a waitlist) shows
its waiting count in the grid; screenshot.

### H11 — The mobile drawer lets the page scroll behind it

**Why (verify first):** classic fixed-drawer bug — with the drawer open,
swiping scrolls the page underneath, so you close it onto a different scroll
position. `src/components/shell/sidebar.tsx` sets no body scroll lock.

**Build:** if it reproduces at 390px, lock body scroll while `mobileOpen`
(effect toggling `overflow:hidden` on `<body>`, cleaned up on close/unmount).

**Done when:** with the drawer open, attempting to scroll doesn't move the
page behind the scrim; closing restores scroll exactly.

### H12 — Print stylesheet

**Why (verify first):** `/me/print` exists for counselor-visit printouts —
check whether printing it (and the roster) includes the sidebar, launcher and
filter chrome. Almost certainly yes, since nothing declares print styles.

**Build:** `@media print` rules in `globals.css`: hide the sidebar rail, the
Gatsby launcher, toasts, filter rows and action buttons; let tables print
full-width with their scroller cap removed (`max-h` → none, `overflow`
visible). Pairs with H4's poster page.

**Done when:** print preview of `/me/print` and `/admin/students` shows
content only — no rail, no launcher, tables uncapped.

### Definition of done — Hyein

- All 12 items shipped-with-evidence or skipped-with-reason in `HANDOFF.md`.
- eslint + tsc clean; the 19-route × 2-viewport sweep clean (H1 especially —
  the roster card layout must not reintroduce horizontal scroll).
- Everything committed to `asb-dashboard-overhaul`, tree clean.
- `HANDOFF.md` gains a "Hyein" section so Haerin starts with full knowledge.
