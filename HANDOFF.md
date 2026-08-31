# Handoff — sthsasb.com Monday production-readiness push

Context window hit the 300K guard mid-Wave-3. Everything below is committed
to `gatsby-cleanup-auth-fixes` — nothing uncommitted, nothing at risk. Start
the next session by reading this file, then continue with Wave 3B.

Full plan this work follows: `.context/attachments/XnAaMT/plan.md` (if still
present in this worktree's `.context/`) — six waves, four already fully or
partially done. This file only covers what changed and what's left; the
plan has the original evidence/reasoning for every fix.

## Environment setup (already done, still valid)

- `npm install` run, `.env.local` created with `DATA_BACKEND=mock`, a
  generated `AUTH_SECRET`, and `ADMIN_EMAILS=imjoshuahwang@gmail.com,phamm@esuhsd.org`.
- Dev server workaround: Turbopack's dev font loader is broken in this
  environment (`Can't resolve '@vercel/turbopack-next/internal/font/google/font'`,
  unrelated to our code — a Next 16 canary/Turbopack bug). Run dev with
  `npm run dev -- --webpack`, not the default. Production builds don't hit
  this path, but double-check at the Wave 6 production-build step anyway.
- Admin login: `imjoshuahwang@gmail.com` / `asb-dev`. Plain staff login:
  `advisor@esuhsd.org` / `asb-dev`. No student accounts are seeded — register
  one via `/login` → "Create account" tab if you need to test as a student
  (8-digit student ID required, e.g. `88888888`).
- Browser testing: use the `browse` binary directly —
  `/Users/joshuahwang/.claude/skills/gstack/browse/dist/browse` — not the
  `/browse` Skill wrapper (that loads a large doc into context every call).
  Refs (`@e1` etc.) go stale fast on this dev server (HMR-related); prefer
  CSS selectors (`#some-id`, `button:has-text('X')`) over `@refs` between
  separate command invocations.

## Done and committed

1. **`987c7f5` Wave 1** — the four launch-blocking bugs: opportunity-creation
   datetime bug (split into date+time inputs, per-field errors), the
   `phamma`→`phamm` admin-email typo (4 spots) + staff-gating widened per
   the two-tier role decision, Teachers-tab leak on the student leaderboard
   (plus a URL-bypass the fix agent caught: `?side=teachers`), and the STHS
   Drive/Integrations removal from all five surfaces.
2. **`9ffd641` Wave 2** — killed three N+1 query patterns in
   `src/lib/data/supabase.ts` (student home ~26→2 queries, admin dashboard
   triage ~38→10, `/admin/hours` ~166→4) via bulk queries grouped in
   memory. New `DataAPI.getHoursForEmails()` bulk method, mirrored in
   `mock.ts` and `supabase.ts`. Wrote (did NOT run)
   `supabase/migrations/0011_query_storm_indexes.sql` — a composite
   `(opportunity_id, state, created_at)` index on `signups`, reasoned
   through carefully (every query against that table filters both columns
   together; `hours_entries` needed no new index, its existing
   `student_email`-leading index already covers the new bulk query).
   **Josh needs to run this migration** via the Supabase dashboard SQL
   editor before Monday (see `docs/data-backend.md` for the project's
   documented convention — this project doesn't use `supabase db push`).
3. **`130d71b` Wave 3, part 1** (3A + 3C of the plan's 3-agent wave):
   - Session cookie bumped to v2 with a `profileComplete` flag, computed at
     mint time and **re-minted** the moment `/welcome` completes a
     student's profile (that re-mint is load-bearing — without it a
     student finishing the wizard would loop back to `/welcome` forever
     for the rest of their 30-day session; this is a real trap I found by
     reading `src/proxy.ts`'s own comment block, which explains exactly
     why the DB check existed — the plan's suggested fix as literally
     stated would have reintroduced that bug). `proxy.ts` and the student
     home page now trust the cookie; old v1 cookies fall back to the
     previous DB check gracefully.
     - Files: `src/lib/auth/session.ts`, `src/lib/types.ts`,
       `src/lib/auth/index.ts`, `src/app/login/actions.ts`,
       `src/app/(site)/welcome/actions.ts`, `src/proxy.ts`,
       `src/app/(site)/page.tsx`.
   - `motion/react` split out of the always-loaded sidebar shells into
     `src/components/shell/sidebar-motion.tsx`, loaded via `next/dynamic`
     — confirmed via network trace it now code-splits into its own chunk.
     Desktop rail animation deliberately kept non-deferred (SSR'd) since
     it's always-visible content, not a decorative overlay — deferring it
     would blank the sidebar on first paint, a real regression.

All three commits: full-repo `tsc --noEmit` and `eslint` clean, verified
live in the browser against the running mock-backend dev server.

## Not started — do these next, in this order

### Wave 3B — cache the public opportunity board + leaderboard
**Deliberately deferred** because it shares `src/app/(site)/page.tsx` with
3A (now landed, so this is unblocked) — run it solo, not parallel with
anything else touching that file.

- Target: `db.listOpportunities()` (used by the student board) and
  `db.leaderboard()` — cache with a short lifetime, invalidated instantly
  on any staff create/edit/delete.
- **Use `unstable_cache` from `next/cache`, NOT the new `"use cache"`
  directive.** I checked: `"use cache"` requires setting
  `cacheComponents: true` in `next.config.ts`, which is an app-wide
  rendering-model flag change (Next 16's Cache Components) — too broad and
  risky to flip two days before launch for what should be a narrow,
  surgical cache on two reads. `unstable_cache` is the older stable
  primitive, works today without that flag, supports `tags` +
  `revalidate` (seconds) + `revalidateTag`.
- Invalidation points already exist and are the right hooks: this codebase
  already calls `revalidatePath(...)` at every staff mutation site (grep
  `revalidatePath` across `src/app/admin/*/actions.ts` and
  `src/components/student/actions.ts` — e.g. `src/app/admin/actions.ts:196`
  calls `revalidatePath("/leaderboard")` already). Add a matching
  `revalidateTag(...)` call alongside each existing `revalidatePath` call
  for the tag(s) you choose, rather than inventing new invalidation
  call-sites from scratch.
- Verification: before/after page-load timing + a browser network trace
  showing repeat loads hit the cache (per the original plan's Wave 3 done
  condition).

### Wave 4A — exclude admins from every count
- **Confirmed real bug** by reading `src/lib/data/derive.ts:62-70`
  (`buildLeaderboard`): it buckets staff via `isStaffEmail()` (pure domain
  check from `src/lib/students.ts`), which does NOT know about
  `isAdminEmail()` (in `src/lib/auth/index.ts`, checks `ADMIN_EMAILS`).
  Mr. Pham's `phamm@esuhsd.org` matches the staff domain, so he lands in
  `staffRank`/staff totals even though `deriveRole()` elsewhere correctly
  calls him "admin". Josh's decision: admins (Mr. Pham + anyone in
  `ADMIN_EMAILS`) excluded from counts entirely; regular staff still count.
- Fix: `buildLeaderboard` (and grep for any other count/total/ranked-list
  site — the brief for this should say "students, staff, and hours alike"
  per the plan) needs to filter out `isAdminEmail(email)` before bucketing,
  not just split by domain.
- **Watch for a circular-import risk**: `isAdminEmail`/`adminEmails` live
  in `src/lib/auth/index.ts`, which imports `next/headers` (`cookies()`).
  `derive.ts` is a pure data-processing module used by both `mock.ts` and
  `supabase.ts` — importing from `auth/index.ts` pulls that dependency in
  even though `isAdminEmail` itself doesn't need it. Consider moving
  `isAdminEmail`/`adminEmails` into `src/lib/students.ts` (the "who counts
  as what" file, no next/headers dependency) and re-exporting from
  `auth/index.ts` for backward compat, rather than importing across that
  boundary directly.
- Smaller and more mechanical than 4B — do this one first, solo.

### Wave 4B — demo mode + first-login walkthrough
- Do this **after** 4A lands, solo (both may plausibly touch
  `src/app/admin/page.tsx` — 4A for count correctness, 4B for walkthrough
  anchors — sequencing avoids a conflict).
- Demo mode: a Settings toggle, fake triage cards/hours/signups/students,
  **in-memory only, never written to Supabase**. Recommended architecture
  (not yet built, just reasoned through): since triage deck / hours sheet /
  students list are already client components with real interactivity, add
  a client-side `DemoModeContext` + toggle (persisted in `localStorage` or
  a cookie) that each relevant client component reads — when on, render
  synthesized fake props instead of the real ones passed down from the
  server, entirely client-side. This structurally guarantees "never
  touches the database" (it never calls a server action at all when demo
  data is showing) rather than relying on a convention. Toggling off just
  re-renders with the real server-fetched props already in hand.
- First-login walkthrough for Mr. Pham: a simple sequential tour
  (dashboard → triage deck → opportunities → hours → calendar), gated on a
  persisted "has seen it" flag keyed by email. **No new npm dependency** —
  no tour library is in `package.json` (checked: base-ui, lucide, motion,
  no shepherd/driver.js/etc.) and installing one two days before launch is
  out of proportion to the ask. Build it with the existing `Dialog`
  primitive from `src/components/ui/`.
- Done when (per the plan): dashboard totals no longer count Mr. Pham,
  demo mode fills the triage deck with fake work on toggle-on and leaves
  real data untouched on toggle-off.

### Waves 5 and 6 — untouched
Red team + load test + full QA sweep (Wave 5), then integration/lint/build
+ handback summary (Wave 6). Full detail in the original plan.

## Process notes for whoever continues this

- Each wave: launch scoped Agent-tool subagents on non-overlapping files
  (see the prompts used for Waves 1-3 in this session's transcript for the
  level of detail that worked well — exact file:line grounding from
  reading the actual code first, not just the plan's summary, caught two
  real bugs the plan's phrasing would have introduced: the leaderboard
  URL-bypass and the session-cookie infinite-loop trap).
- After each wave: full-repo `npx tsc --noEmit` + `npx eslint src/`, review
  `git diff --stat` for unexpected file touches, live-browser-verify the
  plan's stated "done when" condition, then commit before starting the
  next wave.
- `git status` right now: clean, on `gatsby-cleanup-auth-fixes`, 3 commits
  ahead of what existed at session start (Waves 1, 2, 3-part-1).
