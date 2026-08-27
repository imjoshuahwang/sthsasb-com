# HANDOFF — sthsasb.com dashboard overhaul

Branch `asb-dashboard-overhaul` (workspace `surat`). Nothing committed. Written
2026-08-26 because the chat that did this work hit its context budget; appended
to the same day by the follow-up chat that shipped the club → activation
relation.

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
- **Nothing is committed.** ~85 changed files sitting in the working tree.
- **Check for a stale `next dev` on :3204 before starting one.** A server left
  running by a previous chat keeps serving, and because the `ops` store lives on
  `globalThis` it survives hot reload — so new code renders against the *old*
  seed and the numbers quietly disagree with the source. `lsof -nP -iTCP:3204
  -sTCP:LISTEN`, kill it, restart. Cost 20 minutes of chasing a phantom bug.
