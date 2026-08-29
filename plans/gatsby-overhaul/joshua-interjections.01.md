# Joshua interjections — round 01 (2026-08-29)

Mid-flight UI/UX feedback from Josh, delivered as 12 annotated screenshots against the
live `sthsasb.com` admin app, during the ongoing overhaul tracked in
[`COORDINATOR.md`](./COORDINATOR.md).

**How to use this file:** this is meant to be read and folded into wave planning by
whoever is coordinating (main chat / Opus), not handed raw to independent worktree
agents. Several items touch the same two files (`sidebar.tsx`, `nav-bar.tsx`) that
`COORDINATOR.md` Lane 1A already owns — dispatching them as separate disjunct worktrees
risks two agents editing the same shell files and producing conflicting diffs. Route
them through one shell-owning lane, in the dependency order below, the same way
`COORDINATOR.md` sequences its waves. Future rounds of Josh feedback should be added as
`joshua-interjections.02.md`, `.03.md`, etc. — append, don't overwrite.

Codebase map referenced below (confirmed via Explore agent, 2026-08-29): Next.js App
Router + Tailwind + shadcn/ui, single app, Supabase backend.

---

## Batch A — app shell (nav bar, sidebar, branding, dashboard)

Source: screenshots 1–6 of the first message (numbered circles 1–4 across two shots,
plus two unlabeled context shots). All of Batch A lives in the same two files
(`src/components/shell/nav-bar.tsx`, `src/components/shell/sidebar.tsx`) that
`COORDINATOR.md` Lane 1A already owns ("shell + branding") — should land as one lane,
sequentially, not fanned out.

### 01. Remove the top navigation bar entirely
Kill `src/components/shell/nav-bar.tsx` (currently renders "Santa Teresa ASB" wordmark,
Opportunities / My Hours / Leaderboard / Clubs links, STHS Drive external link, "Mr.
Pham" + "Sign out"), unmount it from `src/app/layout.tsx`. Shift main content up to
reclaim the vertical space it occupied.

### 02. Move profile + sign-out into the sidebar
Rehouse "Mr. Pham" + sign-out (currently `src/components/student/sign-out-button.tsx`,
rendered in the nav bar) into the existing bottom-left user profile block in
`src/components/shell/sidebar.tsx` (~line 148–160), behind a dedicated
Settings/Integrations control rather than bare inline text.

### 03. Add an Integrations tab/section
New section in the lower sidebar, near the profile block, for external tool/service
connections. No existing integrations surface in the codebase to extend — this is net
new. Scope of "what integrations" (Drive? Telegram bot? future LLM providers per Batch
D?) needs a one-line answer from Josh before building; don't guess the list.

### 04. Enlarge the Gatsby logo ≥3x
`src/components/shell/sidebar.tsx` (~line 77), Gatsby logo link at the top of the rail.
Note `COORDINATOR.md` already tracks a Gatsby logo asset
(`public/gatsby-logo.png`, sourced from `.context/attachments/53d6gA/Gatsbylogo.png`) —
confirm that's still the asset in use before resizing.

### 05. Redesign the dashboard to prioritize Pham's daily tasks
Position "Gatsby" near the top of `/admin` (dashboard page), surface "Build today's
slides" and quick hours-review/sort actions prominently. Overlaps with
`COORDINATOR.md` Wave 2 Lane 2A ("dashboard v2") — that lane already reorders the
dashboard (metrics row, coming-up, heatmap, slides button with progress bar). Fold this
requirement into that lane's spec rather than re-doing dashboard layout twice.

---

## Batch B — sidebar hierarchy, Signups, student profile

Source: screenshots 1–2 of the second message.

### 06. Fix Signups dropdown text truncation
`src/components/admin/signups-view.tsx` (~line 55–73), shadcn `Select` event picker.
Full event titles + dates currently clip. Make width auto-expand to content, or apply
clean truncation with an accessible full-text affordance (title attr / tooltip)
instead of hard clipping.

### 07. Promote "Hours" to a top-level sidebar tab; nest Students/Teachers under it
`src/lib/nav.ts` (`ADMIN_NAV_ITEMS`, ~line 32). Current flat order is Dashboard,
Triage, Opportunities, Signups, Hours, Students, Clubs, Gatsby, Calendar, Audit — this
requires an actual hierarchy change (parent/child), not just reordering. Check whether
`sidebar.tsx` supports nested/indented nav items at all before scoping as small; if not,
that's new sidebar capability, not a data change.

Note: `COORDINATOR.md`'s UX principles section pins the sidebar IA as a flat list
("Dashboard, Triage, Opportunities, Signups, Hours, Students, Clubs, Gatsby, Calendar,
Audit") and explicitly says Leaderboard is not its own admin section. This item changes
that pinned IA — flag it back to Josh as a deliberate deviation, not an oversight, when
it lands.

### 08. Balance student profile header + hours controls layout
Student detail view (`src/app/admin/students/[email]/page.tsx` per
`COORDINATOR.md` bug #12 — built in Wave 1 Lane 1B). Name/email header block and +/-
hours controls currently visually unbalanced. Pure layout fix, low risk.

---

## Batch C — Clubs page

Source: screenshots 3–4 of the second message.

### 09. Sticky search bar at top of clubs table
`src/components/admin/clubs-table.tsx` (admin view). Note this is the *admin* clubs
table — `COORDINATOR.md` Lane 1C separately owns the *public* `/clubs` page and its
`SafeClub` privacy projection. Confirm which surface(s) this applies to; don't
accidentally add search that leaks club advisor/president contact fields into the
public projection.

### 10. Category filter tabs
Volunteer / Academic / Gaming (D&D) / Writing / Diplomacy (MUN), etc. Requires a
`category` field on club data — check `src/lib/data/seed/clubs.ts`
(new per `COORDINATOR.md` Lane 1C, generated from
`.context/attachments/nDwGDT/STHS 26-27 Club Information - Sheet1.csv`) for whether
category is already captured from that CSV or needs adding.

### 11. Contact Advisor / Contact President action buttons
Inline buttons next to advisor/president columns. On the *admin* table this is
straightforward (mailto: or similar). If also wanted on the public page, this directly
intersects the `SafeClub` privacy projection (`COORDINATOR.md` bug #14) — public users
must not receive raw advisor/president email addresses. Needs a decision: does "Contact"
on the public page open a relay/form instead of exposing the address directly?

---

## Batch D — Gatsby interface rebuild (needs its own scoping pass, not a quick slice)

Source: screenshots 5–7 of the second message. **This is the one item `COORDINATOR.md`
explicitly deferred** — its parking lot lists "ChatGPT-style Gatsby web chat" as
post-Monday-launch scope. Confirm with Josh whether this round supersedes that deferral
before starting; if yes, this needs its own wave, not a slice tacked onto Batch A–C.

Current state confirmed via codebase scan: **no existing chat/LLM integration
anywhere** — no GLM, Cerebras, gpt-oss, or model-picker code in `src/`. This is a
from-scratch build, not a retrofit of something partial.

### 12. Replace `src/components/admin/gatsby-manager.tsx` layout with a chat/dashboard UI
Modeled after ChatGPT / LM Studio. Current layout ("ASB everything manager" header,
Project board kanban, Messages panel, Paperwork panel) gets replaced wholesale.

### 13. Embed the "Messages" component natively inside Gatsby
Currently a channel-tabbed panel (Team notes / Homecoming / Rallies / Fundraisers) in
`gatsby-manager.tsx` (~line 135). `COORDINATOR.md` bug #18 already flags this panel's
channel label as hardcoded to "Mr. Pham" — fix that as part of the embed, not
separately.

### 14. Remove the Paperwork section entirely
`gatsby-manager.tsx` (~line 144) + associated server actions in
`src/app/admin/gatsby/actions.ts`. Straightforward deletion once the rest of the page
is rebuilt around it.

### 15. Dual model backends: GLM 5.3 Flash (default) + Cerebras `gpt-oss-120b` (fast path)
Presented to Pham as "Simple" vs. "Hard work", not model names. This is new
infrastructure: API keys/credentials for both providers, a backend routing layer, and a
UI toggle. Needs: where do keys live (env vars, which secret manager — same pattern as
`AUTH_SECRET`/`GATSBY_SHARED_SECRET` in `COORDINATOR.md`'s Josh action queue?), and a
cost/rate-limit understanding before wiring either provider.

### 16. Gatsby executes actions directly via "JUI skills" (events, hours, schedules)
This is the highest blast-radius item in the entire round — tool-calling / function
execution with write access to student hours and event data. `COORDINATOR.md`'s UX
principles are explicit that "Gatsby earns trust, not attention... always propose →
confirm, never act unilaterally (Pham is explicitly anti-AI-screwing-up)." Any
implementation must preserve that propose-then-confirm gate; "execute actions directly"
as literally stated in the request conflicts with that standing principle and should be
reconciled with Josh before scoping, not silently softened or silently built as asked.

---

## Batch E — STHS Drive relocation

Source: screenshot 8 of the second message.

### 17. Move STHS Drive from top header into sidebar, after Audit; add fuzzy search; Gatsby as default landing view
Header removal is subsumed by item 01 (whole nav bar goes away). Placement "after Audit"
is a `src/lib/nav.ts` ordering change. Relates directly to `COORDINATOR.md` bug #19
("STHS Drive nav falls back silently to bare drive.google.com when env unset",
`src/lib/gatsby/school-context.ts:6`) — fix the silent-fallback bug as part of this
move, don't relocate a broken link. "Gatsby as default landing view" changes the
post-login redirect (`roleHomePath(role)` in `redirect.ts` per `COORDINATOR.md` Wave 0) —
confirm this applies to all roles or just admin/staff.

---

## Suggested sequencing for a coordinator

1. Batch A (shell) first — nav bar removal and sidebar changes are the container
   everything else in this round (and the rest of the app) renders inside.
2. Batch B + Batch C in parallel (disjoint files: `nav.ts`/`signups-view.tsx`/student
   page vs. `clubs-table.tsx`) — safe to worktree-split.
3. Batch E folds into Batch A's lane (same files, `nav.ts` ordering).
4. Batch D last, as its own wave, after a scoping conversation on items 15–16
   specifically (credentials, and reconciling "execute directly" against the
   propose-confirm principle).
