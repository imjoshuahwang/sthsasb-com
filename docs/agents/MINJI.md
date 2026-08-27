# MINJI — work order (agent 1 of 3: critical UI fixes)

You are **Minji**. Read Part 1 (shared context), then do YOUR mission in Part 2.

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

## Part 2 — Your mission: critical UI fixes (13 items, run first)

You are Minji, the first of the three agents. Your lane is **things that are
broken or misleading right now**. Every item below was found by measuring the
live app this session — the evidence line tells you what was measured, so you
can reproduce it before fixing and re-measure after. Work top to bottom; one
commit per item (or per tightly-related pair, e.g. M2+M3).

### M1 — The New Opportunity dialog is too small and clips its own content

Josh's words: "I want the box to be a little bit bigger so it cannot have these
edges going over."

**Evidence (measured at 1440x900, signed in as phamma):** the dialog is 512x717
with 91px of unused viewport above and below. Its scroll area is
`clientHeight 540 / scrollHeight 610` — **70px of content clipped**, and what's
clipped is the second row of Card-colour swatches, cut through mid-circle. It
looks broken, not scrollable.

**Fix:** in `src/components/admin/new-opportunity-dialog.tsx` (and
`src/components/ui/dialog.tsx` if the constraint lives there): let the dialog
grow to `max-h-[calc(100dvh-4rem)]` and give the content area the room, so at
common desktop sizes (900px tall) **everything fits with zero internal
scrolling**. On short viewports where scrolling is unavoidable, it must scroll
cleanly — no half-swatches at the fold (padding-bottom on the scroller so the
last row rests clear of the edge).

**Done when:** at 1440x900 the scroller reports `scrollHeight <= clientHeight`
(nothing clipped) with all 12 swatches fully visible; at 1280x720 the dialog
still fits the viewport, scrolls smoothly, and the footer buttons are always
visible. Screenshot both.

### M2 — Validation errors are toast-only and the message lies

**Evidence:** submit with title + dates filled but location empty → toast says
"Fill in title, location, start, and end." — three of those four were filled.
No field is highlighted; the toast is bottom-right while the empty field is
top-left.

**Fix:** per-field inline errors. Mark the actually-missing fields
(`aria-invalid`, red ring, short message under the field, e.g. "Where is it?").
Keep a toast only for errors that aren't tied to one field. Focus the first
invalid field on failed submit.

**Done when:** submitting with only location empty highlights only location;
screen reader sees `aria-invalid`; screenshot.

### M3 — Backwards time ranges are too easy to produce

**Evidence:** set Start 15:00, End 13:00 — nothing stops you until a
post-submit toast ("End time must be after the start time.").

**Fix:** when Start is set/changed and End is empty (or now before Start),
auto-fill End = Start + 2h (2h is the seed's modal shift length). Set `min` on
the End input. Keep the server-side check as the backstop.

**Done when:** picking a Start auto-fills a sane End; making End earlier than
Start shows the inline error from M2 before submit.

### M4 — The date inputs don't look like the rest of the form

**Evidence:** the two `datetime-local` inputs render browser-default (native
spinner/calendar chrome, different height and font) next to styled text inputs.

**Fix:** normalize them to the same height, ring, radius and font as the Title
input — `h-9`, `ring-1 ring-border`, `rounded-lg`, same focus treatment as the
form's other fields. Don't fight the native picker popup itself; just the
closed-state chrome.

**Done when:** a screenshot of the form shows one visual family, and the fields
still accept keyboard + picker input at 1440 and 390 wide.

### M5 — The signups table never got the table-shell treatment

**Evidence:** `src/components/admin/signups-view.tsx:101` wraps the shared
`ui/table` in `overflow-hidden rounded-xl ring-1 ring-foreground/10`. Measured
at 390px: the table is 819px wide in a 358px box; it *does* scroll via the ui
component's inner container, but there is **no sticky header, no edge shadows,
and a different ring token** than the five tables that share
`components/admin/table-shell.tsx`.

**Fix:** convert it to `TableScroller` + `STICKY_HEAD` + `ring-border`, same as
roster/audit/paperwork/opportunities/club-standings. Note the ui `<Table>`
renders its own `overflow-x-auto` container (`data-slot=table-container`) —
either bypass `ui/table`'s wrapper or neutralize it so there's exactly one
scroll box.

**Done when:** at 390px the signups table shows the right-edge shadow at rest
and the header stays pinned while 10+ rows scroll under it. Same evidence
style as `docs/ui-polish-log.md` items 2 and 9.

### M6 — Same for the staff hours table

**Evidence:** `src/components/admin/staff-hours-sheet.tsx:102` —
`overflow-hidden rounded-xl ring-1 ring-border` wrapper, no shell.

**Fix + done when:** same treatment and same evidence as M5, on
`/admin/hours` → Staff tab.

### M7 — Same for the student's own hours history

**Evidence:** `src/components/student/hours-history.tsx:52` — students are the
most phone-bound audience and their own history table has no scroll affordance
or pinned header.

**Fix + done when:** same treatment, verified on `/me` at 390px.

### M8 — Same for the public clubs table

**Evidence:** `src/components/clubs/clubs-table.tsx:33` uses
`overflow-hidden rounded-xl border border-border` — a third border idiom.

**Fix + done when:** same treatment on `/clubs`, and the wrapper uses the same
ring token as everything else.

### M9 — A dead student URL silently dumps you somewhere else

**Evidence:** `GET /admin/students/nobody@x.org` returns **307** — a silent
redirect. Bookmark a student who later gets removed and the page just quietly
becomes a different page; no explanation.

**Fix:** in `src/app/admin/students/[email]/page.tsx`, unknown email →
`notFound()` so the app's own 404 (with its "search with ⌘K" escape hatch)
renders instead.

**Done when:** `curl -s -o /dev/null -w "%{http_code}"` on a nonsense email
returns 404, and the browser shows the styled not-found page inside the shell.

### M10 — The signup heat map has no axes

**Evidence:** `/admin` "Signup activity — last 12 weeks" is a bare grid of
cells. A busy cell cannot be dated without hovering; there are no month or
weekday labels at all (flagged in `docs/ui-polish-log.md` "still open" #4).

**Fix:** in `src/components/admin/dashboard/activity-heatmap.tsx`: month labels
along the top (where the month changes column), Mon/Wed/Fri labels down the
side, GitHub-contribution-graph style, in the existing
`font-mono text-[10px] text-muted-foreground` voice. While you're there, the
hover tooltip should read "3 signups · Tue, Aug 11" (count + full date).

**Done when:** a screenshot shows labelled axes at 1440px; at 390px labels
still fit (the grid already scrolls horizontally — labels scroll with it).

### M11 — Toggle chips are invisible to screen readers

**Evidence:** the calendar's Shifts/Tasks/Meetings chips, the leaderboard's
By class/By club pair, the roster/audit/paperwork filter chips — all read as
plain `<button>`s. No `aria-pressed`, so their on/off state is visual-only
(flagged in `docs/ui-polish-log.md` "still open" #5).

**Fix:** every chip that toggles or selects gets `aria-pressed={active}`.
Files: `month-calendar.tsx`, `leaderboard-panel.tsx` (or wherever By class/By
club lives — grep), `roster-table.tsx`, `audit-table.tsx`, `paperwork-view.tsx`,
`hours-tabs.tsx`. Purely additive — no visual change.

**Done when:** `[aria-pressed]` count > 0 on each of those routes and eslint is
clean.

### M12 — Toasts and the Gatsby launcher fight over the same corner

**Evidence:** the Sonner toaster renders bottom-right; the Gatsby launcher is
`fixed bottom-4 right-4 z-40`. A toast appears exactly on top of it.

**Fix:** verify the overlap with a real toast (submit an invalid dialog), then
separate them: offset the toaster above the launcher
(`<Toaster position="bottom-right" offset={...}>` or equivalent in
`src/components/ui/sonner.tsx` / `layout.tsx`), and on mobile put toasts
top-center where there's no launcher underneath.

**Done when:** a screenshot shows a toast and the launcher both fully visible
at 1440px, and a toast at 390px doesn't cover the bottom nav area.

### M13 — Dark mode is half-wired; finish it or kill it (biggest item, do last)

**Evidence:** `globals.css` carries a complete `.dark` token set but nothing
ever adds the class and there is no `prefers-color-scheme` hookup — a phone in
dark mode gets the full-white app. Meanwhile hand-rolled hexes
(`text-[#b45309]` ambers, opportunity colours, the `#e8e8e8` rings) would break
if `.dark` ever did apply.

**Fix (decision rule included):** first try wiring it properly —
`@media (prefers-color-scheme: dark)` applying the existing dark tokens, then
sweep every route in dark for hardcoded hexes and replace them with tokens or
dark variants. **If after ~2 hours of sweeping there are still broken
surfaces, fall back honestly:** delete the `.dark` token block, add
`color-scheme: light` / `<meta name="color-scheme" content="light">` so
form controls and scrollbars stop half-darkening, and log the decision in the
handoff. Either end state is fine; the half-wired middle is not.

**Done when:** either (a) all 19 routes screenshot cleanly in dark and light,
or (b) the tokens are gone, `color-scheme` is declared, and dark-mode phones
get a deliberate light app.

### Definition of done — Minji

- All 13 items either shipped-with-evidence or skipped-with-reason in
  `HANDOFF.md`.
- `npx eslint src` + `tsc --noEmit` clean; two-viewport 19-route sweep clean.
- Every commit on `asb-dashboard-overhaul`, working tree clean.
- `HANDOFF.md` gains a "Minji" section: shipped / skipped / evidence pointers,
  so Hyein starts with full knowledge.
