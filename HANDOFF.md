# HANDOFF — sthsasb.com dashboard overhaul

Branch `asb-dashboard-overhaul` (workspace `surat`). Everything below is
**committed** (8 commits, `git log --oneline` on this branch). Written
2026-08-26 because the chat that did this work hit its context budget; appended
twice the same day — once by the chat that shipped the club → activation
relation, again by the chat that committed everything and started working
through `docs/ideas.md` one by one, which hit the context guard mid-list.

## Fifth session (2026-08-27, planning pass) — read this first

Josh asked for a comprehensive plan splitting the next wave across three
sequential agents named Minji, Hyein and Haerin (NewJeans). **The plan lives in
`docs/agents/` as three self-contained work orders** — hand each file directly
to its agent; each carries the full shared context (Part 1, identical across
the three, master copy in `_shared-context.md`) plus that agent's own mission
(Part 2):

- **`docs/agents/MINJI.md`** — 13 critical UI fixes, each with measured
  evidence from this session. Headliners: the New Opportunity dialog clips
  70px of its own content at 1440x900 (the second colour-swatch row is cut
  mid-circle — Josh's "edges going over"); validation is toast-only and the
  missing-fields message lists fields that were filled; the signups /
  staff-hours / student-history / clubs tables never got the table-shell
  treatment; unknown-student URLs silently 307; the heat map has no axes;
  toggle chips lack aria-pressed; toasts collide with the Gatsby launcher;
  dark mode is half-wired (finish or kill, decision rule included).
- **`docs/agents/HYEIN.md`** — 12 polish/additions: roster as cards on phones,
  calendar day view, duplicate-an-opportunity, poster+QR, year export,
  skeletons, empty-state sweep, "/" focuses search, whole-row click on the
  opportunities grid, waitlist counts in the grid, drawer scroll lock, print
  styles. (25 items total across Minji+Hyein, 13 critical — Josh's minimum.)
- **`docs/agents/HAERIN.md`** — Gatsby on Cerebras (`CEREBRAS_API_KEY` via
  `.env.local`, OpenAI-compatible endpoint, falls back to OpenRouter then
  rules; a retrieval layer feeds real role-gated data slices into CONTEXT so
  it can answer "who has zero hours in grade 12?" — students can never query
  other students); staff password auth (file-backed scrypt store in `.data/`,
  uniqueness + strength rules, lockout ladder 10 fails → 1 min → 3 min → 5
  min, 20th fail alerts Mr. Pham via the dashboard "Needs you" row); and the
  port-3000 handover.

**Recon facts established this session (evidence in the work orders):**
- Dialog: 512x717 at 1440x900, scroller clips 70px, swatches cut. Backwards
  dates ARE caught server-side (toast); capacity ≤ 0 caught; missing-location
  toast wrongly lists all four fields.
- `/admin/signups` table scrolls via the ui-table inner container but has no
  sticky header/edge shadows/ring-border — inconsistent, not unreachable.
- `localhost:3000` = stale `npm run start` from the **moroni** workspace (old
  build). That's why Josh sees the old site there. Haerin's final step kills
  it (after confirming the PID's cwd) and serves this branch's production
  build on 3000.
- No `.env*` exists in this workspace; `.env*` is gitignored; there is no
  CEREBRAS key on disk — Haerin creates `.env.local` with an empty slot.

Nothing else was changed this session — planning only, working tree clean
apart from the new docs.

## Sixth session (2026-08-27, Minji critical UI pass)

All 13 Minji work-order items are now covered. The New Opportunity dialog is
576×823 at 1440×900 and its form body is fully visible (`646px` scroll height
and client height); at 1280×720 it scrolls while the footer remains visible.
It gives inline, focused errors only on the fields that need attention,
auto-fills End to two hours after Start, and gives datetime controls the same
form treatment as the text inputs.

Signups, staff hours, the student hours history, and public clubs now use the
same scroll shell, sticky headers and mobile horizontal affordance. The signup
heatmap has month and weekday axes plus count-and-date hover language. Toggle
chips announce their selected state. Desktop toasts sit above the Gatsby
launcher; phone toasts move to top-center. The half-wired dark theme was
removed in favour of a deliberate light-only interface, including the Next 16
viewport color-scheme export.

The student detail page already used `notFound()` for absent records, but Next
16 Cache Components streamed that as a soft 404. `src/proxy.ts` now turns an
impossible student address into a true 404 before streaming while retaining
the styled in-app not-found screen. Proof: `curl` for
`/admin/students/nobody@x.org` returns `404`; the browser shows “There’s
nothing at this address.” with `robots=noindex`.

Verification: `npx eslint src` and `tsc --noEmit` clean. Browser sweep passed
all 19 routes at 1440×900 and 390×844: every route rendered an `<h1>`, no page
had horizontal document overflow, and none rendered the error boundary.

## Fourth session (2026-08-26, UI polish pass)

Josh: "continue from handoff.md ... they should be like UI polishing features.
You should be making the UI better to use, the UX better to use, functionality,
making sure that the spacing and the visuals look nice."

Nine items, nine commits, all verified in a headless browser rather than
asserted. The blow-by-blow with evidence for each is **`docs/ui-polish-log.md`**
— read that, not this summary, if you need the detail. Working tree clean.

**Shipped:**
1. **Phones scrolled sideways into blank space.** `/admin` was 587px of document
   in a 390px viewport, `/admin/opportunities` 1004px. Two causes: grid items
   sized by their own non-wrapping text, and absolutely-positioned `sr-only`
   labels escaping a scroll box that wasn't a positioning context.
2. **Pinned column headers** on all five admin tables (roster is 40 rows, audit
   is 200). Shared classes now live in `src/components/admin/table-shell.tsx`.
3. Not a bug: the dark circle over the account name in every screenshot is the
   **Next.js dev-tools badge**, not our avatar. Don't chase it again.
4. **The Gatsby launcher** shrank from a 121px pill to a 44px circle that
   expands on hover. It had been parked on top of a date on `/me`.
5. **Real `not-found.tsx` and `error.tsx`** in the app's own type, inside the
   shell. Note: Next 16 renamed the error boundary's `reset` prop to `retry`.
6. **`/admin/today` was telling Mr. Pham he was done** on days nothing was
   scheduled, with four unverified students listed underneath.
7. **Keyboard focus on the eight search boxes** went from 1.4:1 to 7.1:1
   contrast against their rest state, 1px to 2px.
8. **A nav click now shows it landed** — the clicked item's icon spins, via
   `useLinkStatus` (imported from `next/link`, not `next/navigation`).
9. **Edge shadows on the tables** so a column cut off at a phone's edge no
   longer looks like a column that ends there.

**Still open, with reasoning:** the last section of `docs/ui-polish-log.md`.
Short version — the roster wants a card layout on phones rather than a table you
swipe; dark mode is half-wired (`.dark` tokens exist, nothing sets the class);
`loading.tsx` is deliberately absent until Supabase is behind these pages.

**Method that worked, reuse it.** Measure in the browser before changing
anything (`document.documentElement.scrollWidth` at 390px found three real bugs
in one command), then re-sweep all 19 routes at 390x844 and 1440x900 after each
change. That sweep caught a regression I introduced in item 9 within a minute.

## Third session (2026-08-26, ideas pass)

Josh: "commit it" (done — see git log) then "I dispatched a list of 25 ideas
... start building them one by one, sequentially." The list is
`docs/ideas.md` (31 ideas, not 25 — trust the file over Josh's memory of it).

**Shipped and verified this pass, each its own commit:**
- **#28 no-show pattern flag** — roster filter chip + red flag at 3+ no-shows.
- **#29 bulk-message a filtered set** — "Message these N" on the roster turns
  the current filter into a named group thread.
- **#20 class/club aggregates** — By class / By club toggle on `/leaderboard`,
  under `lib/hours.ts:classYearForGrade()`.
- **#19 hours by category** — `lib/hours-category.ts` infers athletics/dances/
  clubs/office from title text, shown on `/admin/hours`.
- **#6 auto-close signups 1h before start** — `lib/signup-policy.ts`, enforced
  in both `signUp()` implementations (mock.ts *and* supabase.ts — the
  supabase.ts half is unverified, no live Supabase in this workspace), shown
  on `SignupButton` before the click.
- **#7 shift swaps** — the mechanic already existed (cancel auto-promotes the
  waitlist); this made it visible: "Give up my spot" + "N waiting" instead of
  a bare "Cancel". Verified end-to-end in the browser (Alex Tran → Football
  Game Concessions → waitlist dropped 2→1).
- Confirmed **#17 (pace framing)** was already shipped in the prior session;
  marked `[built]` in the doc, no code change.

**Stopped here — context guard fired at 301K.** Did NOT start #5 (clone last
year's calendar) — read a few files, wrote nothing. Working tree is clean.

**Remaining unbuilt, roughly in priority order:**
1. **#5 clone last year's calendar.** No prior-year data exists in the seed —
   build this as "duplicate any existing opportunity" (prefill the
   NewOpportunityDialog from an existing one, new dates only), not a fake
   "last year" archive. `src/components/admin/new-opportunity-dialog.tsx` and
   `src/app/admin/actions.ts` (`createOpportunityAction`) are the files.
2. **#30 day view** — one date across shifts/attendance/tasks/paperwork/audit.
   `/admin/calendar` (`month-calendar.tsx`) already aggregates by date; a day
   view is the same join, more detail, one date.
3. **#31 end-of-year export** — bundle hours-by-student, paperwork-by-club,
   meetings into one downloadable archive. Precedent: `export-csv-button.tsx`.
4. **#4 shift requires a skill/seat.** Don't widen the `Opportunity`/`DataAPI`
   schema (see gotcha below) — store the requirement in `ops.ts` keyed by
   opportunityId, check it in `signUpForOpportunity` (student/actions.ts)
   *before* calling `db.signUp`, same pattern as #6.
5. **#8 poster mode + QR.** `qrcode.react` is already a dependency — this is
   more tractable than it looks. One page per opportunity, big title, QR to
   `/o/[id]`.
6. **#9 waitlist promotion notices — investigated, not built.** Real gap:
   there is no student-facing notification surface of any kind. The `dm`
   message groups used for password resets (`ops-actions.ts`) are admin-only —
   grep confirms no student page reads `ops.listMessages`. Building this
   honestly means designing that surface first (email? a student inbox
   page?), not faking a notice into somewhere nobody looks. Flagged in
   `docs/ideas.md`, not marked built.
7. **#10 weather-aware shifts — blocked.** Needs an external weather API and
   there's no key in this workspace (same shape as the Gatsby/OPENROUTER_API_KEY
   gap below). Needs a decision from Josh before it's worth building.

## First session (2026-08-26) — the original overhaul

## The goal

Josh gave a long list covering: session persistence, the student dashboard, a
much bigger admin dashboard for Mr. Pham, a collapsible sidebar, keyboard
shortcuts, Gatsby as a real access interface, messaging, task delegation, a
calendar, Google Drive context, plus written deliverables (25+ feature ideas, a
Notion study with 25+ of Mr. Pham's problems, and a bug hunt).

## DONE and verified

Verification = the dev server on :3204, 20 routes returning 200 with a staff
cookie, `eslint src` clean, `tsc --noEmit` clean, and browser screenshots.

**The headline bug — sessions didn't persist.** `/api/auth/mock` set the cookie
with no `maxAge`, which makes it a *session* cookie: gone when the browser
closes. Now 400 days, `secure` in production, plus `src/proxy.ts` re-issuing it
on every navigation so an active user's clock never runs down. Verified against
the live `Set-Cookie` header.

**Everything else in `docs/bug-report.md`** — 12 bugs found and fixed, each with
what broke and why. Highlights: staff sign-in was adding Mr. Pham to the
*student* roster; the capacity badge really did overflow (`"Full — waitlist
open (2 waiting)"` into an `h-5 whitespace-nowrap overflow-hidden` badge); the
hours chart silently dropped a student on 9.5h; `middleware.ts` is deprecated in
Next 16 and is now `proxy.ts`.

**New surfaces, all reachable and rendering:**
- Collapsible left sidebar (⌘\), state in a cookie so there's no flash.
- ⌘K command palette with single-letter chords (V = verify today, Z = zero
  hours, D = drafts, N = new opportunity). Every shortcut is a deep link.
- Student dashboard `/dashboard` — semester framing, pace, next-up, delegated
  tasks, suggested shifts.
- Big admin dashboard `/admin` — "needs you" row, 8 stat tiles that are each a
  link to the set they count, signup heat map, hours distribution.
- `/admin/today` — end-of-day attendance, two explicit buttons per student,
  "everyone showed", unverified past shifts follow you forward.
- `/admin/students` — roster with sentence search. **Verified live:** "seniors
  in 5th with no hours" → grade 12 · period 5 · zero hours → 4 students.
  "juniors who are officers" → grade 11 · officers only → 5 students. All local,
  no model call.
- `/admin/students/[email]`, `/admin/hours` (students | staff tabs),
  `/admin/audit` (split by kind), `/admin/resets` (approve/deny + a required
  message, pre-filled with the `E@stside` default), `/admin/tasks`,
  `/admin/messages` (with deterministic suggested replies), `/admin/paperwork`
  (real RPO/fundraiser/activation/transfer data from the Drive tracker),
  `/admin/calendar`, `/leaderboard` (its own tab now), `/gatsby`, `/me/print`,
  `/api/ics` (add-to-calendar).
- Gatsby: side panel (⌘J) + full tab. Rules first, model second, capped at 25
  model-backed questions per person per day. **Verified answering with zero
  model calls.**

**Nitpicks from the list, all done:** "Tap for details" removed (replaced with a
hover flip glyph), "click any cell to edit" removed, drafts have their own tab,
the colour palette retuned to one tonal family, the selected-swatch ring no
longer bleeds into the fill, all status text sentence-case from one map, repeat-
weekly with a live preview count, hours round up everywhere.

**Docs written:** `docs/notion-study.md` (Notion's structure + 28 of Mr. Pham's
problems, each marked shipped/designed/open), `docs/ideas.md` (31 ideas),
`docs/bug-report.md`.

## IN PROGRESS / not started

Nothing is half-finished. These were scoped out deliberately:

- **Live Google Drive sync.** The paperwork index is transcribed from the real
  tracker and minutes, not synced. Live sync needs a service account with Drive
  access — a district IT decision, not a code change.
- **Meeting mode** (running a live exec meeting). No design exists; flagged as
  the next design task rather than guessed at.

## Done since this handoff was written (2026-08-26, second session)

**Club → activation relation** — item #1 on the build list, shipped.
`src/lib/clubs.ts` joins the paperwork index to the club info forms over a
normalised club name ("STHS Model United Nations" and "Model United Nations" are
one club) and classifies every account as club / athletics / ASB, so athletic
teams and ASB's own accounts are never flagged for a form that doesn't apply to
them. Six pending requests were added to the `ops` seed as a Meeting 5 queue so
the relation has undecided rows to bite on.

Three surfaces: `/admin/clubs` (renamed from "Club forms") leads with the
activation standing and the money each club has on the line; `/admin/paperwork`
puts the reason on the row and has an "Activation blocked" filter;
`/admin` carries it in the decisions row. Verified in the browser signed in as
Mr. Pham: 3 pending requests, $720, Media Journalism + STHS Book Club + Women
Empowerment Club — each with a *different* reason (no activation at all / its
activation is itself tabled / has an info form but no activation).

One deliberate limit: the activation index only covers the meetings transcribed
so far, so the copy says "not in the index", never "never filed", and clubs that
have never asked for money get no warning at all. Crying wolf on a wall of clubs
would make the real three invisible.

## Next steps, in order

1. `docs/notion-study.md` ends with a prioritised build list. Item 1 is done;
   start at item 2 (meeting mode).
2. Decide the PII question before building paperwork *submission* (storing
   phone numbers and signatures on a non-district site needs sign-off). Status
   tracking, which is what's built, does not have this problem.
3. Wire real Google sign-in — note that the cookie fix above is for the mock
   backend; Supabase manages its own cookie lifetimes.

## Commands and paths

```bash
npm install
npx next dev -p 3204
npx eslint src                          # clean
node node_modules/typescript/lib/tsc.js --noEmit   # clean
```

Sign in at `/login` with any `@students.esuhsd.org` or `@esuhsd.org` address.
`phamma@esuhsd.org` and `phamm@esuhsd.org` are admins.

Key files: `src/lib/auth/index.ts` (session), `src/proxy.ts` (rolling refresh),
`src/lib/hours.ts` (round-up + semesters), `src/lib/data/ops.ts` (the v2 store,
seeded with real Drive data), `src/lib/search.ts` (sentence search),
`src/lib/nav.ts` (nav + shortcuts, shared by sidebar/palette/Gatsby),
`src/lib/gatsby/router.ts` (intent rules).

## Gotchas

- **The store is in memory.** Every dev-server restart reseeds. Nothing typed
  into the demo survives a restart. That's intended until the Supabase project
  exists (`docs/data-backend.md`), but don't demo *into* it and expect the data
  to be there later.
- **`ops.ts` is a second store, on purpose.** `DataAPI` is the frozen contract
  the Supabase backend already implements end to end; widening it would mean
  shipping a dozen half-written Supabase methods. `ops` joins to it by email.
- **Gatsby's model path is unproven here.** No `OPENROUTER_API_KEY` in this
  workspace, so only the deterministic router has actually run. It degrades to
  the router on any failure, but the model call itself is untested.
- **Next 16:** `middleware.ts` → `proxy.ts`; `next lint` is gone, use `eslint`;
  `"use server"` files may only export async functions (two helpers had to move
  out to `lib/auth` and `lib/recurrence` for this reason).
- **Everything is committed now** (as of the third session) — 8 commits on
  `asb-dashboard-overhaul`, working tree clean. This line is stale the moment
  someone makes an uncommitted edit; check `git status`, don't trust this note.
- **Check for a stale `next dev` on :3204 before starting one.** A server left
  running by a previous chat keeps serving, and because the `ops` store lives on
  `globalThis` it survives hot reload — so new code renders against the *old*
  seed and the numbers quietly disagree with the source. `lsof -nP -iTCP:3204
  -sTCP:LISTEN`, kill it, restart. Cost 20 minutes of chasing a phantom bug.

## Haerin (2026-08-27) — Cerebras, staff passwords, and local handover

This lane started from the planning commit; no completed Minji or Hyein section
was present in this handoff or the branch history. Their uncommitted UI changes
were left untouched.

**Gatsby:** `CEREBRAS_API_KEY` is now read server-side from the gitignored
`.env.local`; paste a replacement value there as `CEREBRAS_API_KEY=...` if
needed. Cerebras is tried first, OpenRouter remains the fallback, and either
provider failing returns the existing deterministic routing without a stack or
an invented answer. Cerebras had deprecated the requested `llama-3.3-70b`, so
the verified current default is `gpt-oss-120b` (override with `GATSBY_MODEL`).
The prompt now carries bounded, role-gated live data: a 40-row admin roster
with grade/period/officer/hours/signup count, named-student history and upcoming
signups, opportunities, and activation-blocked club requests. Student questions
about another student return a privacy refusal and the first-name-only
leaderboard link before any model call.

Live Cerebras results (all via `/api/gatsby/chat`):

- Admin zero-hours seniors returned Chloe Duarte, Grace Okafor, Isabella Wong,
  Kai Moana, Maya Rodriguez, Quinn Alvarez, Uma Krishnan, and Yara Haddad.
- Admin Casey Nguyen returned **17 hours**.
- Admin activation query returned **Media Journalism, STHS Book Club, and Women
  Empowerment Club**.
- Student own-hours returned 15h and used no model call.
- Student Casey query returned the privacy refusal and `/leaderboard`.

The Gatsby screen visibly says `Answered from live data · gpt-oss-120b` for a
model response. A process with `CEREBRAS_API_KEY=dummy` returned `null` from the
model helper, which exercises the same routing fallback path.

**Staff passwords:** the new gitignored `.data/staff-auth.json` is an atomically
written scrypt credential/attempt store with a distinct random salt per staff
member. The `/api/auth/mock` endpoint now rejects staff, so the lockout rules
cannot be bypassed. The login dialog turns staff email details into either a
set-password or password screen; its resulting session keeps the existing
400-day cookie. Passwords are at least eight characters, cannot be all digits,
and cannot duplicate another staff password. Ten wrong attempts produced 429
and a one-minute `lockedUntil`; a post-expiry eleventh produced the three-minute
lock. A simulated twentieth failure produced the `Repeated failed staff logins`
row on `/admin` linked to Audit. A correct password still worked after a
development-server restart. The temporary test credential file was removed, so
the first real staff sign-in will begin at set-password.

**Evidence:** `npx eslint src` and `node node_modules/typescript/lib/tsc.js
--noEmit` were clean. Browser checks at 1440px and 390px found no horizontal
overflow on the tested login, Gatsby, and dashboard screens; `/gatsby` showed
Casey’s live 17-hour answer and source label, and `/admin` showed the 20-failure
alert with no current console errors.

**Port 3000:** after the final commit, the old `moroni` server was replaced by
this workspace’s production build. It is a manually started process and will
stop when the machine stops. Restart with:

```bash
cd /Users/joshuahwang/conductor/workspaces/sthsasb-com/surat
npx next start -p 3000
```

## Hyein (2026-08-27) — admin workflow polish

The Hyein implementation is in `f979673` (it landed alongside the final
dashboard-polish commit). This section records the delivery that was missing
from the prior handoff.

- **H1/H8/H11/H12:** the roster is cards below `sm`, search fields on roster,
  audit, paperwork and hours accept `/` unless a person is already typing, the
  mobile sidebar locks document scrolling while open, and print rules remove
  shell/launcher/control chrome while uncapping table scrollers.
- **H2/H7:** calendar cells now navigate to `?date=YYYY-MM-DD`; the server
  renders that day&apos;s shifts, tasks and meetings, including a styled empty
  state. The signups zero-roster case uses `EmptyState`; messages and the
  zero-hours leaderboard already had their intended empty states.
- **H3/H4/H9/H10:** opportunity rows navigate to their signups outside inner
  controls, show active waiting counts, can duplicate details with blank dates,
  and link to a QR poster at `/admin/opportunities/[id]/poster` with a print
  action.
- **H5/H6:** Hours offers one explicitly sectioned year-bundle CSV (student
  hours, paperwork index and meetings) rather than introducing a ZIP
  dependency; dashboard, Students and Paperwork have route-level skeletons.

**Verification:** a fresh `next dev -p 3204` returned 200 for `/admin/students`,
`/admin/calendar?date=2026-08-28`, `/admin/opportunities`, `/admin/hours`,
`/admin/signups`, and the poster route under a staff session. The Aug. 28 day
panel contained Club Rush plus its three Aug. 28 delegated tasks; the Club Rush
poster HTML contained its title and exactly one QR SVG.
`npx eslint src`, `node node_modules/typescript/lib/tsc.js --noEmit`, and
`npm run build` were clean. Required two-viewport screenshot evidence remains
unavailable because the configured gstack browser skill has neither its setup
script nor its binary on disk; do not represent the responsive/print behavior
as browser-verified until that tool is restored.
