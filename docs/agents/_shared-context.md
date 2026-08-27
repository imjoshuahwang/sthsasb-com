# Shared context — read this whole section before touching anything

> This block is identical at the top of MINJI.md, HYEIN.md and HAERIN.md. It is
> also kept standalone here as `_shared-context.md` so it can be updated once.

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
