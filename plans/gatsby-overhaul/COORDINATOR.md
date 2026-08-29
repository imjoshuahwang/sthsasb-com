# GATSBY COORDINATOR PACKET — sthsasb.com SaaS overhaul, Monday launch

Paste this whole file into a fresh Opus 5 (high) chat. It is self-contained: context,
decisions, Josh's action queue, bug inventory, UX principles, wave-by-wave dispatch
plan with model routing, merge rules, and verification. The coordinator's job:
dispatch agent waves, collect ≤15-line reports, verify, merge, dispatch the next wave.

## Ground rules (standing, from Josh's global CLAUDE.md — non-negotiable)

- Repo: `/Users/joshuahwang/conductor/workspaces/sthsasb-com/bandung`, branch
  `staff-signup-invite-code-bugs`, target `origin/main`. Conductor workspace; sibling
  worktrees can be created for parallel lanes (disjoint file sets ONLY).
- **Ask Josh before any push, merge, or deploy.** Report evidence, never assert success.
- Max ~4 concurrent agents per wave. Every agent brief carries: scope, may-touch /
  may-not-touch paths, done conditions, verification commands, "report ≤15 lines".
- Nonstandard Next.js 16: agents must read `node_modules/next/dist/docs/` guides before
  writing framework-touching code.
- Step 0 of execution: copy this packet into the repo at
  `plans/gatsby-overhaul/COORDINATOR.md` and commit it with the logo asset.

## Product vision (why this matters)

Gatsby = the product. sthsasb.com is its first deployment. Goal: Mr. Pham finds it so
good that ASB would pay hundreds/year, then spread to other district schools. The
critical problem being solved: ASB + tech integration (hours tracking first vertical).
Student-facing brand: **"STHS ASB"**. Admin shell + AI: **Gatsby** (black logo,
`.context/attachments/53d6gA/Gatsbylogo.png` → `public/gatsby-logo.png`, commit it).
Gatsby (the AI) is the superpower behind the product but is never forced on Pham:
it appears as suggestions inside his existing flows, always propose → confirm, never
act unilaterally (Pham is explicitly anti-AI-screwing-up).

## Confirmed decisions

| Decision | Value |
|---|---|
| Monday scope | Admin portal fully working + student section fully working + live on prod. UI/UX overhaul IS in scope — it's the point. |
| Bot (Telegram) work | **DEFERRED entirely** — no concurrency work, no hoursbridge wiring this wave. Bridge API routes stay as-is. |
| Staff invite code | `ADMIN_SETUP_CODE=72627` (26-27 school year) |
| Staff rule | code 72627 + any `@esuhsd.org` email → **staff**; `ADMIN_EMAILS` (Pham, Josh) → **admin** (super-admin: teacher leaderboard breakdown, password resets, role mgmt). Students = `@students.esuhsd.org`. |
| Role storage | Derived in `getSession()` (ADMIN_EMAILS → admin, @esuhsd.org → staff, else student). Cookie unchanged → no session invalidation. `accounts.role` column persisted for audit only. |
| Clubs privacy | Structural: `SafeClub` projection + `db.listClubsPublic()` — public pages cannot receive president phone/email/club email. Public: name, advisors, president name, social handle, meeting schedule/location. |
| Grades | District roster (old branch) has none. Build importer that accepts a signup.com CSV when Josh drops it; until then Pham sets grades in UI. |

## JOSH'S ACTION QUEUE — drop these in as you're able; agents prep everything around them

1. **Supabase**: create project `sthsasb` at supabase.com → paste Project URL, anon key,
   service_role key into the chat (or Vercel env directly).
2. **Vercel**: `vercel login` + link the repo project; set env vars when given the list;
   connect the sthsasb.com domain.
3. **Secrets**: run `openssl rand -base64 32` three times → `AUTH_SECRET`,
   `GATSBY_SHARED_SECRET`, `EXPORT_CRON_SECRET`. (`ADMIN_SETUP_CODE=72627` is decided.)
4. **Approve**: each wave's merge; the logo/packet commit + push; final deploy.
5. **signup.com grades export**: download the CSV, drop into `.context/attachments/`.
6. Confirm `ADMIN_EMAILS` final list (currently phamm@esuhsd.org + imjoshuahwang@gmail.com).
7. *(Optional, unblocks slides/sheet export)* Google service account JSON + share the
   target Sheet/Drive folder with it.
8. *(Parking lot, your idea)* Google Form poll: "text a number via iMessage vs download
   an app" — you make it; informs the future Gatsby-bot argument.

## Verified bug inventory (code-level red team, file:line on current branch)

Fix-tracked across waves below. W = wave where it's fixed.

| # | Finding | Where | W |
|---|---|---|---|
| 1 | Staff signup impossible: invite code only consulted for ADMIN_EMAILS; others get "use your @students... email" even with valid code; code silently discarded | `src/app/login/actions.ts:94-106` | 0 |
| 2 | `DATA_BACKEND` typo silently falls back to in-memory mock — prod data loss | `src/lib/data/index.ts` (last line) | 0 |
| 3 | Mock `signUp` no capacity check/atomicity (two racers both confirmed); Supabase safe | `src/lib/data/mock.ts:317-333` | 0 |
| 4 | `register()` account-existence oracle + no lockout (signIn has one) | `src/app/login/actions.ts:108` | 0 |
| 5 | Capacity `min(0)` on update vs `min(1)` on create — live event editable to 0 | `src/app/admin/actions.ts:29,73` | 0 |
| 6 | Card flip one-way: back panel stopPropagation swallows toggle; user wants click-anywhere both ways | `src/components/cards/opportunity-card.tsx:74` | 3 |
| 7 | Card faces lack aria-hidden/inert when rotated — SR reads both, Tab reaches hidden button | `opportunity-card.tsx:30-45` | 3 |
| 8 | "Coming up" bucket-major not date-sorted; full-tomorrow renders below open-next-week | `src/app/admin/page.tsx:37` | 2 |
| 9 | "Recent changes" untyped — no color/type badges | `src/app/admin/page.tsx:102-117` | 2 |
| 10 | Audit: no type filter, no total, hard 200 cap, action/entity never rendered | `src/components/admin/audit-table.tsx`, `audit/page.tsx:5` | 3 |
| 11 | Announcements free-text, no kind/expiry; activeUntil accepted but never passed → immortal | `announcements-panel.tsx`, `admin/actions.ts:139` | 2 |
| 12 | No /admin/students directory or per-student page; grade editing buried in hours table; password reset awkwardly on /admin/hours | `hours-sheet.tsx:232`, `password-reset-card.tsx` | 1 |
| 13 | No student hours-request flow (request + justification + voucher) anywhere | absent | 1 |
| 14 | Clubs privacy safe only by accident (server component discipline, one "use client" from leaking) | `src/app/clubs/page.tsx`, `components/clubs/clubs-table.tsx` | 1 |
| 15 | Club filing duplicate check read-then-write, no uniqueness constraint | `src/app/clubs/actions.ts:43-52` | 1 |
| 16 | Login card heading stays "Sign in" on Create-account tab | `src/app/login/page.tsx:26` | 3 |
| 17 | Triage cards vanish with no directional exit animation, no visible stack | triage deck component | 2 |
| 18 | Gatsby manager channel hardcodes "Mr. Pham" → Pham sees "Message Mr. Pham" | `gatsby-manager.tsx:19` | 3 |
| 19 | STHS Drive nav falls back silently to bare drive.google.com when env unset | `src/lib/gatsby/school-context.ts:6` | 3 |
| 20 | Two migration files both numbered `0002_*` — verify/rename before applying to prod | `supabase/migrations/` | 0 |

Deferred (bot-side, `~/asb-vault/.abby/` — do NOT touch this wave): serial update loop,
pacing sleeps, $1 LLM budget → free-tier death spiral, hoursbridge.py unwired
(markdown ledgers remain bot's truth), drive_sync state bridge. Revisit after Monday.

## Recoverable assets (don't rebuild what exists)

- Branch `asb-dashboard-overhaul` (access via `git show asb-dashboard-overhaul:<path>`):
  `src/components/shell/sidebar.tsx` (collapsible rail, motion, cookie-persisted,
  mobile drawer — needs `src/lib/nav.ts` + `shell/icons.ts` ported and role on
  SessionUser), `app-shell.tsx`, `page-header.tsx`/`empty-state.tsx`/`stat-tile.tsx`
  (as-is), `month-calendar.tsx` (as-is), `dashboard/activity-heatmap.tsx` (as-is; feed
  = ~15 lines from db.listSignups), `admin/calendar/page.tsx` (port shifts feed; drop
  tasks/meetings), `table-shell.tsx`, `stat-card.tsx`, `color-picker.tsx`,
  `command-palette.tsx` (optional), and `src/lib/data/seed/roster.ts` — REAL district
  export: SEED_STUDENTS (~78), SEED_STAFF (@esuhsd.org), SEED_HOURS (~1000 entries).
- Club data: `.context/attachments/nDwGDT/STHS 26-27 Club Information - Sheet1.csv`
  (45 clubs; messy phone+email column — hand-normalize during seed generation).
- Existing QA evidence: `.context/qa-2026-08-28/` screenshots; HANDOFF.md.

## UX principles (the human-centric bar every lane is held to)

Pham's actual jobs, ranked: (1) students sign up for hours easily, (2) create
opportunities fast, (3) confirm attendance in seconds, (4) see per-student hours +
who's behind, (5) export for grade reporting, (6) delegate work, (7) announce.
- **Dashboard = today's work queue**, not a stats page: triage count, today's events,
  quick actions. It persists as sidebar home (never "disappears" after clicking away).
- **Minimize clicks**: attendance = 1 click/student (triage deck); opportunity = 1
  dialog; "how is student X doing" = 1 search in /admin/students.
- **Gatsby earns trust, not attention**: suggestions surface inside existing flows
  (triage suggestion stack, draft announcements) as propose → Pham confirms. Never a
  separate destination he must learn first.
- **Student side mobile-first**: 2-tap signup, /me progress toward the 25h goal.
- Sidebar IA (admin): Dashboard, Triage, Opportunities, Signups, Hours, Students,
  Clubs, Gatsby, Calendar, Audit. Leaderboard is NOT its own admin section (it lives
  student-side; admin breakdown gated to role=admin).

## Model routing

- **Coordinator**: Opus 5 high — this chat. Dispatches, verifies, merges, reports to Josh.
- **Builder lanes**: Sonnet 5 agents, driven natively in this chat (subscription), one
  per lane, worktree isolation for parallel waves.
- **Codex gpt-5.6-terra (medium)**: cross-family REVIEWER only this wave — review the
  W0 auth/register diff and the W1 data-layer diff (different model family catches
  same-family blind spots). Canonical dispatch requires trailing `</dev/null`.
  Codex is also the ONLY runner allowed in `~/asb-vault` (none needed this wave).
- **GLM 5.3 Flash**: low-stakes mechanical only (bulk renames, screenshot sweeps).
  Nothing touching auth, data layer, or the club CSV (real student PII).

## WAVE PLAN — dependency-ordered; checkpoints every ~20 min of agent work

Merge rule: `src/lib/types.ts` and `src/lib/data/index.ts` (+ mock/supabase impls) are
append-zones — lanes may append; coordinator resolves trivial adjacent-append conflicts
at merge. Any lane needing to MODIFY existing lines in those files must own them for
that wave (noted per lane). Between waves: `npx eslint src && npm run build` + browser
click-through + ≤15-line lane reports before dispatching the next wave.

### WAVE 0 — foundation (sequential, THIS worktree, 1 Sonnet agent; Codex reviews after)
Everything else branches from this, so it lands first and merges to main.
- Commit current uncommitted work + `public/gatsby-logo.png` + this packet at
  `plans/gatsby-overhaul/COORDINATOR.md` (push after Josh approves).
- `Role` type + derivation in `src/lib/auth/index.ts`; `SessionUser.role`;
  `roleHomePath(role)` in `redirect.ts`; migration `0004_account_roles.sql`
  (+ rename to fix the duplicate-0002 numbering, bug #20); mock/supabase parity.
- Rewrite `register()` (bug #1): @esuhsd.org + code 72627 → staff; wrong code says so
  explicitly; add register lockout + kill existence oracle (#4).
- `DATA_BACKEND` hard-fail on unknown value (#2); mock signUp capacity/atomicity (#3);
  capacity `min(1)` on update (#5).
- Verify: register matrix (staff+good code / staff+bad code / student / admin / student
  domain with code), build, then Codex Terra review of the auth diff.
- GATE: Josh approves merge to main. Go-live prep (Josh queue items 1-3) can start now.

### WAVE 1 — three parallel worktrees off post-W0 main (3 Sonnet agents)
- **Lane 1A — shell + branding.** May touch: `src/components/shell/**`, `src/lib/nav.ts`,
  `src/app/admin/layout.tsx`, `src/app/layout.tsx` (wordmark "STHS ASB"), sidebar logo.
  Port sidebar/app-shell/page-header/empty-state/stat-tile/icons from
  `asb-dashboard-overhaul`; admin tab nav → sidebar; delete tab-nav usage.
- **Lane 1B — students + hours requests.** OWNS `types.ts` + `data/index.ts` + both
  backends + migrations this wave. `/admin/students` directory +
  `/admin/students/[email]` detail (hours history, signups, add-hours via existing
  `adjustHours`, GradePicker extracted from hours-sheet, password-reset card MOVED
  here; #12). `HoursRequest` type + create/list/resolve + migration
  `0005_hours_requests.sql`; /me request form (hours, justification, optional voucher);
  triage emits `hours_request` cards; approval → adjustHours + audit (#13). Also
  grades-importer stub that reads a dropped signup.com CSV.
- **Lane 1C — clubs.** May touch: `src/lib/data/seed/clubs.ts` (NEW, generated from the
  CSV, hand-normalized), `src/app/clubs/**`, `components/clubs/**`, supabase seed block,
  APPEND-only `SafeClub` + `listClubsPublic()` (#14), uniqueness fix (#15). Public page
  retitled "Club Information 26-27", file-club CTA demoted to small bottom button.
- Verify per lane + merged: staff account sees sidebar minus super-admin panels;
  student requests hours → triage card → approve → totals update everywhere; /clubs
  HTML source greps clean of phone/email. Codex Terra reviews Lane 1B diff.
- GATE: Josh approves merge. Deploy to Vercel preview once env exists.

### WAVE 2 — dashboard + triage (2 parallel worktrees, 2 Sonnet agents)
- **Lane 2A — dashboard v2 + calendar.** Port month-calendar + activity-heatmap +
  `/admin/calendar` (shifts feed only). Recompose `/admin` dashboard: metrics row
  (zero-hours demoted to small link → /admin/students?filter=no-hours), date-sorted
  coming-up (#8), heatmap, typed recent-changes via new `audit-badge.tsx` (#9),
  structured announcements (kind info/event/urgent + optional expiry, migration adds
  `announcements.kind`; #11), slides button with estimated-duration progress bar.
- **Lane 2B — triage feel.** Directional exit animation (card flies toward the
  decision), next-2-cards peek stack, `stackKind` prop reserved for future "suggestions
  from Gatsby" stack (#17). No data-layer changes.
- Verify: dashboard click-through; triage swipes animate directionally; build.

### WAVE 3 — fix batch + live red team (2 Sonnet agents, then 1 QA agent)
- **Lane 3A — one-file fixes**: card-flip both-ways + aria/inert (#6, #7); audit facets
  + total + badge reuse (#10); login card heading (#16); channel label session-aware /
  "Gatsby" channel (#18); Drive misconfig warning (#19).
- **Lane 3B — polish pass**: /jui-saas-grade visual sweep of every admin + student
  surface; mobile pass at 375px; empty states; loading states.
- **Then: live red team** (1 agent, browser): full mutating QA on the deployed preview —
  auth matrix, signup races, both journeys (student register→signup→/me; Pham
  create→triage→export), every bug above re-verified fixed, screenshots to
  `.context/qa-<date>/`.
- GATE: Josh clicks through prod preview → approves final deploy to sthsasb.com.

### GO-LIVE (interleaved, not a wave): as soon as Josh does queue items 1-3
1 Sonnet agent: apply migrations 0001→0005 in order (post-rename), set
`DATA_BACKEND=supabase`, deploy, prod smoke: admin registers w/ 72627, creates
opportunity, student registers + signs up, `curl` bridge routes with bearer secret,
duplicate-signup race, waitlist position. Continuous deploys per merged wave after.

## Coordinator sync protocol (every ~20 min / end of each lane)

1. Collect each lane's ≤15-line report: what shipped, what's unverified, files touched.
2. Run `npx eslint src && npm run build` on the merged result; click through the
   touched surface in the browser (screenshots for anything visual).
3. Resolve append-zone conflicts; anything non-trivial goes back to the owning lane.
4. Post Josh a skimmable checkpoint: outcome first, evidence links, what's next,
   which action-queue items are now unblocked.
5. Dispatch next wave only after the gate clears. Honest partial beats fake complete.

## Deferred / parking lot
- Bot concurrency, hoursbridge wiring, drive-state bridge, directives-in-bot,
  proactive DMs, webhook migration (all bot-side, `~/asb-vault`, Codex-only, post-Monday).
- Pham→group delegation UI (directives) — design exists (own `Directive` type, on-ask
  surfacing); build after Monday launch feedback.
- ChatGPT-style Gatsby web chat; other-schools multi-tenancy; VPS upscaling.
- Josh's Google Form poll (iMessage number vs app download) — informs bot investment.
