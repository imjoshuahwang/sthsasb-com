# STHS Website Audit — Condensed Findings

Four agents audited the live Silver Trail High School website (clubs & orgs, school bank,
athletics, academics) as research for this build. This file condenses their findings — real
URLs and specifics preserved as found — plus the running list of things that should be
flagged directly to Mr. Pham.

See also: [`what-asb-does.md`](./what-asb-does.md) · [`pham-needs.md`](./pham-needs.md) ·
[`paperwork-workflows.md`](./paperwork-workflows.md)

## Clubs & organizations

The clubs page is a **23-link farm** pointing into the ASB Drive — not a real directory. The
link labeled "master club list" actually points at the **2024-25 archive**, i.e. it's
stale relative to the current year. Separately, the **public club-list sheet leaks club
president phone numbers** — this is real PII exposed on a page anyone can reach (see "flag
to Pham" below).

The real-world paperwork paper loop is documented in full in `paperwork-workflows.md`:
minutes → Doc → print → blue lockbox (Room 803) by Thursday lunch → Wednesday 3pm ASB meeting
→ email verification → admin signature → finance clerk → checks cut Fridays 2:15pm — roughly
8 days end to end, with visibility today reduced to two spreadsheet booleans.

Charter renewal: a 4-part packet, **due November 1**, a **full annual re-do** (not an
incremental update), requiring **3 wet signatures**. The build plan's backlog flags a
"Nov 1 charter-renewal countdown workflow" as validated-but-not-this-wave.

Money rules the site documents (also listed in full in `paperwork-workflows.md`): 80/20
carryover, no gift cards, no crowdfunding, no inter-club loans, receipts due within 7 days,
purchase only after approval, deposit within 1 business day.

ICC (Inter-Club Council): 6 meetings per year; more than 3 absences risks charter revocation
— but attendance is **not currently tracked** anywhere.

## School bank

Finance information lives at **`/resources-services/bank`** — notably, the site's Student
Activities page itself has **zero links to finance**, so a student or officer looking for
money information from the obvious starting point won't find it without knowing to look
elsewhere.

- **ASBWorks** is confirmed as the ledger system.
- Balances published to the public are **biweekly PDF dumps**, not live/current data.
- Bank clerk: **Michelle Lopez**. The site's mailto link for her has a **typo**:
  `loopezm@` (extra "o") instead of the correct `lopezm@esuhsd.org`.
- The page states **"RPOs due Thursdays"** — consistent with the Thursday-lockbox deadline in
  the paper loop.
- There are **two competing "official minutes" documents** linked from the site — i.e. it's
  ambiguous which one is actually authoritative.
- For comparison, the audit notes the **district's canonical RPO PDF** (used at a sister
  school, Andrew P. Hill) includes a few things STHS's version doesn't: a checklist, a
  treasurer certification, and a page-2 minutes schema.

## Athletics / STABC

STABC (the athletic booster organization) will only pay vendors against **"a PO or an
invoice"** — and that PO **originates on the ASB side**, meaning athletics purchasing already
depends on ASB paperwork even though the two are organizationally separate. The grant flow
for boosters is entirely paper-based: Coach + AD signatures, due the **15th of the month**,
**once per sport per year**, with supporting docs due by **June 15**. Grant eligibility is
gated on meeting attendance and Snack Shack staffing — i.e. it's structurally similar to an
hours-tracking problem.

Separately: the site has **22 team pages that are empty stubs**, **zero prices published**
anywhere for athletics costs, and the stated rule "don't hand money to coaches" has **no
supporting infrastructure** to actually enforce it.

## Academics

Key finding: STHS has **no service-hour graduation requirement** — graduation runs on 220
credits, and Honor Night recognition is based on GPA, not hours. This matters directly for
this project: it means the real demand for hours-tracking isn't a graduation checkbox, it's
**college-application activity logging** — i.e., the actual use case is closer to a UC
application / Common App activity-list export than a compliance requirement. This is
reflected in the build plan's backlog as a "UC/Common App activity export" idea, not yet
built.

Also noted: counseling is still **analog** (paper hall passes), there is **no school-run
tutoring**, and the audit explicitly recommends this project **stay out of** course
selection, credit audits, transcripts, and financial aid — none of that is in scope.

## Flag to Pham — ops list

Concrete issues surfaced by the audits that should be raised with Mr. Pham directly, separate
from anything this project builds:

1. **PII leak** — the public club-list sheet exposes club president phone numbers.
2. **Mailto typo** — the bank page's link for Michelle Lopez reads `loopezm@` instead of
   `lopezm@esuhsd.org`.
3. **Two competing "official minutes" docs** — linked from the site with no indication which
   one is authoritative.

The build plan also notes these need Pham's sign-off before any real-user data ships: written
OK on writing real PII into the new app at all, plus confirmation of the correct Telegram bot
username and Discord invite URL for the site's banner/link slots.
