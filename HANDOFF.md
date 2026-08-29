# HANDOFF — Gatsby overhaul, Waves 0-2 done, Wave 3 next

Coordinator packet: `plans/gatsby-overhaul/COORDINATOR.md`. Read that first for
full context (product vision, bug inventory, wave plan, model routing). This
file is the delta since that packet was written: what shipped, what's left,
and recon already done for Wave 3 so the next session doesn't redo it.

## State: `main` is at `39eb3bc`, pushed. Working tree clean.

Waves 0, 1, and 2 are merged to `main` and pushed to origin. All verified live
in a browser (screenshots taken along the way, not saved to disk anywhere
durable — re-verify visually if you want evidence again, it's fast).

### Wave 0 (commits `b3be9bc`, `6d3e805`)
Role derivation (admin/staff/student from email, never from the cookie),
fixed staff registration (bug #1 — invite code was discarded for non-admin
emails), killed the register existence-oracle + added lockout (#4), hard-fail
on bad `DATA_BACKEND` (#2), mock signUp capacity guard (#3), capacity min(1)
on update (#5), renumbered the duplicate `0002` migrations (#20). Codex
cross-review caught and fixed two real issues after initial merge: a shared
lockout counter between register/sign-in that let an attacker lock out a real
student, and a backslash open-redirect (`?next=/\evil.example`).

### Wave 1 (commits through `f45a31b`)
Three parallel lanes, merged with one small append-zone conflict (import
lists in `data/{index,mock,supabase}.ts`, trivially unioned):
- **1A**: collapsible Gatsby-branded sidebar replacing the old tab-nav, exact
  10-item IA (Dashboard/Triage/Opportunities/Signups/Hours/Students/Clubs/
  Gatsby/Calendar/Audit), cookie-persisted collapse state.
- **1B**: `/admin/students` directory + `/admin/students/[email]` detail,
  `HoursRequest` type + full flow (student requests on `/me` → `hours_request`
  triage card → approve grants hours via `adjustHours`), grades-CSV importer
  stub (`src/lib/import/grades-csv.ts` — assumed `name,email,grade` columns,
  **no real CSV exists yet to confirm this shape against**).
- **1C**: `SafeClub` + `listClubsPublic()` — structural fix for the
  phone/email privacy leak on public `/clubs` (was safe by accident before).
  Real 46-club seed data from the CSV. Club-filing duplicate-check race fixed
  with a real DB uniqueness constraint. **Real phone numbers/personal emails
  from the CSV were deliberately NOT committed** (placeholder "on file" text
  instead) — a judgment call by that lane to avoid putting minors' contact
  info in git history permanently; `SafeClub` never surfaces those fields
  anyway so nothing user-facing depends on the real values being seeded.

### Wave 2 (commits through `39eb3bc`)
Two parallel lanes, merged clean (no conflicts):
- **2A**: fixed "Coming up" bucket-major sort bug (#8 — now genuinely
  date-sorted), typed `AuditBadge` component (reusable, Wave 3 should reuse it
  in the full audit table), structured announcements (`kind`:
  info/event/urgent + optional expiry — the expiry field existed in the
  backend before this but the UI never actually passed it, so everything was
  immortal; now fixed end-to-end, migration `0007`), simulated progress bar on
  the slides button, `/admin/calendar` (shifts-only month view — clicking a
  day opens a small in-page detail panel, then a second click reaches
  `/admin/signups?opportunityId=...`; two clicks not one, a minor UX rough
  edge if you want to tighten it in the polish pass), signup-activity heatmap.
- **2B**: triage cards now fly off in the decided direction before removal
  (was: instant vanish, no exit animation) — implemented via a card-local
  "leaving" state rather than `AnimatePresence`, see the code comment for why.
  More visible peek-stack depth. Added optional `stackKind` prop (unused
  behaviorally yet, reserved for a future "Gatsby suggestions" stack reusing
  this same component).

Minor flagged-not-fixed: a pre-existing mock-backend quirk where the
attendance-confirm toast name occasionally doesn't match the card just
decided (cosmetic, mock-only, unrelated to any wave's scope — didn't
investigate further).

## What's next: Wave 3 (recon already done, not yet dispatched)

Per the coordinator packet, Wave 3 is two parallel lanes + a live red-team
pass, then Josh's go-live gate. Recon for Lane 3A is already done — bug
locations confirmed on the current `main`, ready to paste into an agent brief:

**Lane 3A — one-file fixes:**
- **#6/#7 card flip** (`src/components/cards/opportunity-card.tsx:74`): the
  back face has `onClick={(e) => e.stopPropagation()}`, which swallows the
  click before it reaches the parent's flip toggle — so clicking anywhere on
  the back face does nothing except the small explicit "Back" button. Fix:
  remove the blanket stopPropagation, keep it only on the actual
  `SignupButton` interaction (or restructure so only real interactive
  children on the back stop propagation, not the whole face) so tapping the
  back flips it back to front, matching the front's behavior. Also add
  `aria-hidden` + `inert` to whichever face is currently rotated away (front
  when flipped, back when not) — right now a screen reader announces both
  faces' content simultaneously and Tab reaches the back face's SignupButton
  even while the front is showing.
- **#16 login heading** (`src/app/login/page.tsx:26`, `src/app/login/
  login-card.tsx`): `CardTitle` saying "Sign in" is hardcoded in the SERVER
  component (`page.tsx`), but the active tab (Sign in vs Create account) is
  client-side state inside `LoginCard`. Fix: move the heading into
  `LoginCard` (lift the `Tabs` value into local state there) so it reads
  "Sign in" or "Create account" based on the actually-active tab; `page.tsx`
  keeps just the "sthsasb" wordmark line.
- **#10 audit table** (`src/components/admin/audit-table.tsx`,
  `src/app/admin/audit/page.tsx`): currently renders only time/actor/detail —
  `action` and `entity` are in the type but never shown, no type filter, no
  total count, hard 200-row cap never surfaced to the user. Reuse the
  `AuditBadge` component Wave 2 built (`src/components/admin/audit-badge.tsx`)
  for the action-type column, add a filter (dropdown or tab strip) by that
  same entity-type derivation, show a total count, and surface the 200-cap
  (e.g. "showing the most recent 200" when the count is hit).
- **#18 Gatsby channel label** (`src/components/admin/gatsby-manager.tsx:18-20`):
  channels are hardcoded `{ id: "mr-pham", label: "Mr. Pham" }` etc. — any
  signed-in staff member (not just Pham) now reaches this page since Wave 0
  made `/admin/*` staff-accessible, and sees "Message Mr. Pham" as a channel
  option regardless of who's actually signed in or who the advisor is. Make
  the "mr-pham" channel's label session-aware — e.g. derive it from
  `ADMIN_EMAILS`'s primary admin's display name, or just rename the channel
  generically (e.g. "Advisor") rather than hardcoding a specific person's
  name. `GatsbyManager` doesn't currently receive the session — you'll need
  to pass the admin's display name down from `src/app/admin/gatsby/page.tsx`
  (which can call `getSession()` — see how other admin pages do this).
- **#19 Drive misconfig warning** (`src/lib/gatsby/school-context.ts:6`):
  `STHS_GOOGLE_DRIVE_URL` silently falls back to bare `https://drive.google.com/`
  when the env var is unset — a dead-end link with no indication anything's
  wrong. Add a way to detect/surface the misconfiguration (e.g. export a
  boolean alongside the URL, or check `driveUrl === "https://drive.google.com/"`
  at the call site) and show a small warning badge/tooltip in
  `GatsbyManager`'s Drive link when it's the fallback rather than a real
  configured folder.

**Lane 3B — polish pass** (not yet recon'd): `/jui-saas-grade` visual sweep of
every admin + student surface, mobile pass at 375px, empty states, loading
states. Also worth folding in while touching `/admin/calendar`: the day-click
UX needing two clicks to reach signups (see Wave 2A note above) is a natural
polish-pass fix if there's room.

**Live red team** (after 3A+3B merge): the coordinator packet calls for this
against a *deployed preview*. As of this handoff, Josh has not yet completed
the go-live queue (Supabase project, Vercel link, the three `openssl rand`
secrets — see `plans/gatsby-overhaul/COORDINATOR.md` "JOSH'S ACTION QUEUE"),
so there is no deployed preview to test against yet. Options: (a) run the red
team against the local mock-backed build instead and flag that the *deployed*
pass still needs to happen once go-live queue items land, or (b) check with
Josh on go-live queue status before this step. Don't attempt an actual Vercel
deploy or touch real secrets without his explicit go-ahead — this is flagged
as a hard gate in both the standing instructions and the coordinator packet.

## Process notes for whoever picks this up

- **Merge pattern that's worked for 3 waves running**: dispatch each wave's
  lanes as parallel background agents with `isolation: "worktree"`, each
  based off `origin/main` at the wave's start commit, each told to commit
  locally and NOT push/merge. Once all lanes in a wave report done, create an
  `waveN-integration` branch off `origin/main`, merge each lane's branch in
  with `--no-ff`, hand-resolve any append-zone conflicts in
  `types.ts`/`data/index.ts`/`data/mock.ts`/`data/supabase.ts` (so far always
  trivial import-list unions), run `npx next typegen` (needed after any new
  route files — Next's typed-routes cache goes stale otherwise and produces
  false `tsc` errors), then `npx eslint src && npx tsc --noEmit && npm run
  build`, then a manual browser click-through of anything the wave touched,
  then push straight to `main` (fast-forward, since `waveN-integration`
  branches from `origin/main`).
- Josh explicitly approved this git-push-to-main-per-wave pattern for the
  remainder of the overhaul ("build the remainder... you're the orchestrator,
  not the builder") — he does NOT need to be asked again before each wave's
  merge/push. He DOES still need to approve the actual go-live deploy
  (Vercel/Supabase/secrets/DNS) — that's a separate, higher-stakes action this
  delegation doesn't cover.
- `.env.local` in the repo root (gitignored) has `DATA_BACKEND=mock` and dev
  secrets already set up for local testing — every builder-lane agent so far
  has been told about it and used it rather than reinventing one, except two
  lanes whose worktrees needed a fresh `npm install` + a throwaway
  `.env.local` copy (worktrees don't share `node_modules` or gitignored
  files with the main checkout — expect to tell Wave 3's lanes the same
  thing, or have them copy `.env.local` from the main worktree).
- Seeded logins for manual testing (mock backend): admin `phamm@esuhsd.org` /
  `asb-dev`; staff `advisor@esuhsd.org` / `asb-dev`; students register fresh
  via `/login` with any `@students.esuhsd.org` address, no invite code needed.
- The `~/conductor/repos/sthsasb-com` worktree's local `main` branch (commit
  `8c7b77e`, "Read the dashboard head-count off the real roster") is STILL
  diverged from `origin/main` and was never touched — it predates this
  session's Wave 0 push and was left alone as someone else's possibly
  in-progress work. Investigate before assuming it's safe to discard.

## Open items outside this session's scope
- Josh's go-live queue (packet "JOSH'S ACTION QUEUE", items 1-3 specifically:
  Supabase project + Vercel link + secrets) — unblocks deploy, still pending
  as of this handoff.
- signup.com grades CSV hasn't been dropped yet — the importer stub's assumed
  column format (`name,email,grade`) is unconfirmed against a real export.
- Google service account JSON for Sheets/Slides export — optional, unblocks
  the slides/sheet export features being real rather than stubbed.
