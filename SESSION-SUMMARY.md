# Session summary — 2026-08-24

What got built and decided in the session that produced this repo, so work can
continue from GitHub / Conductor without re-deriving context.

## What shipped: sthsasb.com v1 (this repo)

A signup.com replacement for Santa Teresa ASB volunteer hours, built by 8 parallel
agents in one afternoon on a shared contract (`src/lib/types.ts`, `src/lib/data/index.ts`).

- **Stack**: Next.js 15 (App Router, TypeScript), Tailwind + shadcn/ui + beUI
  (`beui.dev`, Motion animations), Supabase (Postgres) for data, deployed to Vercel.
- **Design**: Linear/ChatGPT-style — white, quiet, rounded, one accent color.
  Currently blue (`#3b5bdb`); the school's own site uses burnt orange/coral
  (`#C05000` / `#F26849`) — an open rebrand decision, not yet made.
- **No student login for hours** — Google sign-in gated to `@students.esuhsd.org`,
  full name required (not free text) so hours don't split across "Josh H." vs
  "Joshua Hwang".
- **Hours**: opportunity board with Canvas-style flip cards, capacity + waitlist
  derived from signup order (never stored, never double-booked), attendance
  confirmation is what awards hours (signup alone does not), leaderboard shows
  first-name + last-initial only, My Hours page with a 25h/semester progress bar.
- **Admin** (`/admin`, gated to `phamm@esuhsd.org` + `imjoshuahwang@gmail.com`):
  spreadsheet-style inline editing across Opportunities/Signups/Hours/Clubs/Audit
  tabs, attendance check-off, remove-with-reason, full audit log, CSV export
  everywhere.
- **Clubs**: native intake form replacing the corrupted Google Form ecosystem
  (see audit below), case-insensitive duplicate guard (newest submission wins),
  public roster page that never shows phone/email, explicit "paper packet still
  required" callout per district audit rules.
- **Gatsby bridge**: 5 secured REST endpoints (`/api/gatsby/*`, bearer-token
  auth) so the existing Telegram bot can read opportunities and sign students up
  without owning a second copy of the hours data. A tested Python client
  (`asb-vault/.abby/hoursbridge.py`, 30 passing tests) is ready but **not yet
  wired into the live bot** — that's a deliberate next step, not an oversight.
- **Sheet mirror**: nightly one-way export of every table to a Google Sheet for
  Mr. Pham (dormant until service-account env vars are set — see `.env.example`).

### Key design decisions (and why)

- **Google Sheets as database was rejected** in favor of Supabase, because
  capacity/waitlist logic needs atomic writes a spreadsheet can't give you
  without real risk of double-booking the last spot.
- **Hours ownership**: the website is the one source of truth for hours: not
  the vault's existing markdown ledgers (`.abby/hours.py`), not a second Sheet.
  Two systems writing hours attached to a grade was treated as the single worst
  outcome available and designed out from the start.
- **Signup ≠ hours earned.** An admin must confirm attendance before hours land
  in a student's total. Verified live: a student's total stayed unchanged after
  signing up, and moved only after the admin checked the attendance box.

### What's still open from v1

- Real Supabase cloud project not yet created (local Docker-based Supabase was
  proven to work — schema, RLS, waitlist cascade, all verified — but nothing is
  live yet). `docs/data-backend.md` has the exact non-technical steps.
- Google sign-in not yet turned on for real (mock login stands in).
- Vercel deploy / domain wiring not yet done.
- `@MyShua_Bot` Telegram username needs confirming as the real Gatsby bot.

## The club-forms mess: audited, not yet migrated

`asb-signup-plan/club-forms-audit.md` (delivered separately, not in this repo)
proved what broke: the 2025-26 Club Information Form responses have a
**scrambled submitter-email column** — 0% of 34 old rows match their own club,
12 are provably swapped with a different club's contact. The 12 (later 9
confirmed-clean) 2026-27 rows are trustworthy. Verdict: archive everything
2025-dated untouched, don't repair it — the annual re-file rule already makes
old contact data worthless for compliance.

## STASB v2: the bigger paperwork platform (designed, not built)

Josh's ask expanded mid-session from "hours tracking" to "one site that
replaces every ASB Google Sheet ecosystem" — RPOs, transfer requests,
fundraiser applications, club activation, meeting minutes, the whole paperwork
void clubs submit into. A 4-agent research wave plus one adversarial review
agent produced `asb-signup-plan/research/` (6 files, not in this repo):

- **r1** — school website audit: the public "Official Active Club List" is
  actually a **login-walled Google Sheet** — the club roster isn't really
  public. Site runs on Google Sites. Two different docs are both labeled
  "ASB Meeting Minutes."
- **r2** — live Drive audit (via a connected read-only Drive connector): ~35
  tracker/form artifacts found. **Three unsynced RPO trackers** describe the
  same purchases; the ASB-side tracker's PO-number column is almost always
  empty — the real PO numbers live only in the district finance clerk's
  separate sheet. Transfer/fundraiser/activation requests have **no tracker at
  all** — status only exists as prose inside whichever meeting-minutes doc is
  current.
- **r3** — full functional map of everything ASB does, sourced from the
  `asb-vault` (423-note Obsidian second brain), organized by "hat" (class,
  event machine, club government, bank, athletics support, tooling, cultural
  constraints, pain points). Headline: iMessage has beaten 4 replacement
  attempts as ASB's internal coordination tool — don't try to replace it.
- **r4** — the STASB architecture: intent-router front page, a paperwork state
  machine (Draft → Submitted → Under Review → Approved | Tabled(reason +
  action items required) | Rejected → Completed), an `officers` table linking
  real people to clubs (shared club logins were considered and rejected — they
  would recreate the "who actually submitted this" problem that's already
  the RPO tracker's biggest failure), and a **Google-stays-the-editor,
  STASB-becomes-the-only-status-index** design — never a two-way sync.
- **r5** — adversarial review of r1-r4. Caught real problems:
  - The v2 migration plan as drafted would have pulled PO numbers from the
    *empty* ASB tracker column instead of the clerk's sheet where the real
    numbers actually live — corrected in the plan.
  - A state-machine bug: a club could silently withdraw an *already-approved*
    item back to Draft, erasing an exec vote with no trace — fixed in the
    design (withdrawal only allowed before review starts).
  - **No design exists yet for how the 5-person exec council runs a live
    meeting** (approve/table in the room) — flagged as the next design task
    before any v2 build starts.
  - **FERPA / student-privacy never came up anywhere in the wave**, despite
    the plan eventually storing phone numbers, emails, and photographed
    signatures. Flagged as a real blocker for the *paperwork* features
    specifically — hours tracking (this repo) doesn't have this problem.
  - The Drive-index design quietly assumes Drive API access the current
    service account doesn't have — likely a district IT decision, not
    something Josh or Mr. Pham can grant unilaterally.

### Three decisions still only Josh can make (unresolved as of this commit)

1. Rebrand the accent color to the school's actual orange/coral, or keep the
   current blue?
2. Before building any paperwork-storage features: get the district's sign-off
   on storing student PII (phone numbers, signatures) on a non-district site,
   or scope v2 down to status-tracking only (no new PII) until that's cleared?
3. Build `/exec` (agenda builder + live meeting mode) next, or ship the
   club-facing paperwork status tracker first? (Angry clubs argue status-first.)

## Where to look next

- This repo (`sthsasb-com` on GitHub) — the working hours-tracking app.
- `~/asb-signup-plan/PLAN.md` — the up-to-date master plan (was stale earlier
  in the session; corrected before this commit).
- `~/asb-signup-plan/research/` — the STASB v2 research wave, r0 through r5.
- `~/asb-signup-plan/club-forms-audit.md` — the forms-corruption forensics.
- `~/asb-vault/.abby/hoursbridge.py` + `test_hoursbridge.py` — Gatsby's tested
  client for this API, not yet wired into the live bot.
