# HAERIN — work order (agent 3 of 3: Gatsby, auth, handover)

You are **Haerin**. Read Part 1 (shared context), then do YOUR mission in Part 2.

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

## Part 2 — Your mission: Gatsby on Cerebras + staff passwords + the port-3000 handover (run third)

You are Haerin, the last agent. Your lane is the two real features — a
model-backed Gatsby that answers from live data, and staff password auth with
lockouts — plus the final step that puts the whole branch in front of Josh on
localhost:3000. Read the "Minji" and "Hyein" sections of `HANDOFF.md` first.

Ship in the order below: Gatsby (G1-G3), then auth (A1-A4), then the handover
(F1). Auth touches sign-in, so leave yourself time to test it end to end.

---

### Lane A — Gatsby answers real questions with Cerebras

#### How Gatsby works today (read these files first)

- `src/lib/gatsby/router.ts` — deterministic intent rules; the product.
- `src/lib/gatsby/model.ts` — the ONLY model call in the repo. OpenRouter,
  `OPENROUTER_API_KEY`, 9s timeout, returns `null` on any failure so the
  router's prose is the fallback. There is no key in this workspace, so the
  model path has never actually run here.
- `src/app/api/gatsby/chat/route.ts` — rules first; model only when rules
  don't fully answer; per-person daily budget via `ops.checkGatsbyBudget`.
- Posture (Mr. Pham's, keep it): **AI assists, it never decides.** Gatsby is
  read-only, never claims to have acted, never invents numbers.

#### G1 — Cerebras as the model provider

Josh: "Gatsby is able to go through the data and parse through it using my
CEREBRAS_API_KEY, and then it's able to find the answer."

**Build:** teach `src/lib/gatsby/model.ts` to use Cerebras when
`CEREBRAS_API_KEY` is set, falling back to OpenRouter if only that key exists,
and to rules when neither does. Cerebras is OpenAI-compatible:

```
POST https://api.cerebras.ai/v1/chat/completions
Authorization: Bearer $CEREBRAS_API_KEY
body: { model, max_tokens, temperature, messages }   # same shape as today
```

Default model `llama-3.3-70b` behind a `GATSBY_MODEL` env override (verify the
model id against Cerebras' current list at implementation time; if the API
rejects it the error path must degrade to rules like today, never surface a
stack). Keep the timeout, the `null`-on-failure contract, and the budget cap.

**Key handling:** `.env*` is gitignored. Create `.env.local` with
`CEREBRAS_API_KEY=` left empty, and tell Josh in your handoff section exactly
where to paste his key. `gatsbyConfigured()` should return true when either
key is present. **Never commit or log the key.**

**Done when:** with a dummy key, `/api/gatsby/chat` degrades to routing with
the "model didn't answer" note (proves the failure path); with Josh's real key
(if he's added it before you finish — check `.env.local`) a novel question
returns model prose with `usedModel: true`. If no real key exists by the end,
say so honestly in the handoff — the failure-path evidence still counts.

#### G2 — Give the model real data to answer from

Today the model only sees ~10 summary numbers (`promptFor` in the chat route),
so "who hasn't earned any hours in 12th grade?" is unanswerable even with a
key.

**Build:** a deterministic retrieval layer in the chat route (or a new
`src/lib/gatsby/context.ts`): detect what the question is about and inject the
relevant data slice into the CONTEXT block, bounded and role-gated —

- **Students/roster** (admin only): name, grade, period, officer role, hours,
  signup count — the `ops.listStudents()` + `db.listStudents()` join the
  roster page already does.
- **A named student** (admin only): match names in the question against the
  roster; include that student's hours history and upcoming signups.
- **Shifts/signups:** open opportunities with dates, capacity, filled,
  waitlist counts; for admins, who's signed up for a named shift.
- **Paperwork/clubs** (admin only): club standings + at-risk requests from
  `lib/clubs.ts`.
- **Their own data** (students): own hours, own signups — never anyone
  else's. **A student asking about another student gets the privacy line, not
  data.** This gate is the one non-negotiable in this feature.

Cap each slice (~40 rows, the roster size) and raise `MAX_OUTPUT_TOKENS` to
~400 for data answers. The router's destinations still ride along — the model
writes prose *around* links the rules chose.

**Done when (test these five in the Gatsby panel, screenshot each):**
1. Admin: "who has zero hours in grade 12?" → names that match
   `/admin/students?filter=zero` + grade 12.
2. Admin: "how many hours does Casey Nguyen have?" → 17h (seed value).
3. Admin: "which clubs are blocked on activation?" → the three at-risk clubs.
4. Student: "how many hours do I have?" → their own number.
5. Student: "how many hours does Casey have?" → refusal + pointer to the
   leaderboard (which is the sanctioned, first-name-only surface).

#### G3 — Say where the answer came from

**Build:** the panel (`gatsby-console.tsx` / `gatsby-panel.tsx`) already shows
a note line; extend it so model answers read "Answered from live data ·
<model>" and rules answers keep their current framing. No fake confidence —
if the model path failed, the existing "built-in routing" note stays.

**Done when:** both variants are visible in screenshots from G2's tests.

---

### Lane B — Staff passwords with lockout

Josh's spec, verbatim requirements: staff set their **own unique password**
("if there's overlapping passwords, they need to find another one"); it's
**remembered**; **after 10 failed attempts wait 1 minute, then 3, then 5**;
**on the 20th failed attempt Mr. Pham gets an alert**.

#### Current state (read first)

- `src/app/login/login-card.tsx` — one form for everyone; posts to
  `/api/auth/mock` which only checks the email's domain. Any staff address
  signs straight in — that's the hole you're closing.
- Session cookie: 400-day `maxAge`, re-issued on every request by
  `src/proxy.ts` — "remember it" is already true once sign-in succeeds; don't
  touch the cookie machinery.
- `ops.ts` is the operational store; resets/audit live there already.

#### A1 — Credential store (file-backed, or passwords die on every restart)

The ops store reseeds on restart — fine for demo data, useless for
credentials. **Build a small file-backed slice:** `.data/staff-auth.json`
(add `.data/` to `.gitignore`), loaded lazily, written atomically on change:

```ts
{ [email]: { hash, salt, createdAt },
  attempts: { [email]: { count, lockedUntil, alerted } } }
```

Hash with `node:crypto` **scrypt** (no new deps) + per-user random salt.
**Uniqueness check:** on set, verify the candidate against every stored
staff hash (scrypt with each user's salt at staff scale is cheap); if it
matches anyone's, reject with "That password is already taken — pick another."
(Yes, that phrasing leaks that a collision exists; at a staff roster of ~10
that's the trade Josh explicitly asked for.)
**Strength floor:** ≥ 8 chars and not all digits — Josh: "if you just do
password, they might just spam numbers."

#### A2 — The two-step staff login flow

In `login-card.tsx` + a new `/api/auth/staff` route (leave the student path
exactly as it is):

1. Staff email entered → check-status call → **no password on file:** show
   set-password (password + confirm, strength + uniqueness errors inline —
   match Minji's M2 inline-error pattern). Setting it signs them in.
2. **Password on file:** show password prompt. Success → the same session
   cookie as today (remembered for 400 days).
3. Wrong password → generic "That's not the password for this account" — and
   the attempt counter ticks (A3). Don't reveal whether the email exists
   beyond what the domain check already reveals.

Server-side enforcement lives in the API route — the client form is UX only.

#### A3 — Lockout ladder

Per staff email, server-side, in the file-backed store (a browser restart must
not reset it):

- Failures 1-9: allowed, counter increments.
- **10th failure → locked 1 minute.** Next failure after that lock → **3
  minutes.** Every subsequent failure → **5 minutes.**
- While locked, the API returns 429 with `lockedUntil`; the login card shows a
  live countdown ("Try again in 0:43") and disables the submit.
- A **successful** login resets the counter and lock state.

#### A4 — The 20th failure alerts Mr. Pham

On the 20th cumulative failure (once — `alerted` flag, reset on success):
write an `ops` audit event and surface it in the **"Needs you"** decisions row
on `/admin` (`src/app/admin/page.tsx`, same shape as the password-resets
entry): "Repeated failed staff logins — <email>, 20 attempts", linking to
`/admin/audit`. There's no email/push infrastructure — the dashboard row IS
the alert channel, and Josh knows that's the deal.

**Done when (test the whole ladder with curl or the browser):**
- New staff sets a password; signs out; signs back in with it. Restart the dev
  server; the password still works (file store proves out).
- Second staff member trying the same password is rejected on uniqueness.
- "12345678" rejected (all digits); "pass" rejected (short).
- 10 wrong guesses → 1-minute lock with countdown; the 429 carries
  `lockedUntil`; after expiry the next failure locks 3 minutes (you can
  shorten the windows via a test-only env override if waiting is impractical —
  say so in the handoff if you do).
- Screenshot the dashboard alert row after the 20th failure.
- Students still sign in exactly as before; `phamma@esuhsd.org` sets a
  password like any other staff.

---

### Lane C / F1 — Put the new site on localhost:3000 (the very last step)

Josh: "On my localhost on 3000, it just still looks like the old version."

**Why:** port 3000 is held by a **stale `npm run start` (production build) from
the `moroni` workspace** — old code, old build. Verified:
`lsof -nP -iTCP:3000 -sTCP:LISTEN` → node PID whose cwd is
`…/workspaces/sthsasb-com/moroni`.

**Do, after everything above is committed:**
1. Find and kill the squatter: `lsof -nP -iTCP:3000 -sTCP:LISTEN`, confirm the
   PID's cwd is the moroni workspace (`lsof -p <pid> | grep cwd`) — kill only
   if it is; if something else owns 3000, stop and flag it in the handoff.
2. From THIS workspace: `npm run build && npx next start -p 3000`
   (production build, so what Josh sees is what would deploy). If the build
   fails, fix or honestly report — do not leave 3000 dead.
3. Verify: `curl -s localhost:3000` returns the app; screenshot `/admin`
   signed in as phamma showing a change from this wave (e.g. the new login
   flow or the bigger dialog) so it's visibly the new version.
4. In your handoff section, note that :3000 is a manually-started server that
   dies with the machine — restart command included.

### Definition of done — Haerin

- G1-G3, A1-A4, F1 shipped-with-evidence or skipped-with-reason.
- eslint + tsc clean; 19-route × 2-viewport sweep clean (the login card
  changed — check `/login` at 390px specifically).
- No secrets in any commit (`git log -p | grep -i cerebras` shows code, never
  a key). `.env.local` and `.data/` gitignored.
- Everything committed to `asb-dashboard-overhaul`, tree clean, and
  `HANDOFF.md` gains a "Haerin" section: what shipped, the five Gatsby test
  results, the lockout-ladder test results, and the :3000 restart command.
