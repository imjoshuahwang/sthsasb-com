# What ASB Actually Does

Plain-language map of Silver Trail High School's ASB (Associated Student Body) operation —
what it runs, who runs it, and the systems of record it currently depends on. This is the
starting point for anyone (human or agent) new to the project; the other four files in
`docs/asb-notes/` go deeper on specific pieces.

See also: [`pham-needs.md`](./pham-needs.md) ·
[`paperwork-workflows.md`](./paperwork-workflows.md) ·
[`drive-inventory.md`](./drive-inventory.md) · [`sths-site-audit.md`](./sths-site-audit.md)

## The verticals ASB runs

| Vertical | What it is |
|---|---|
| **Clubs & organizations** | Chartering, activating, and tracking every student club — from initial club-info submission through annual charter renewal (due Nov 1, a full 4-part packet with 3 wet signatures every year). |
| **School bank / finance** | The money side: club accounts inside ASBWorks, purchase requests (RPOs), fundraiser approvals, transfers, checks. This is the paperwork pipeline described in `paperwork-workflows.md`. |
| **Student activities / events** | Campus-wide events like the Homecoming Rally (Oct 9, a 90-minute window with skit/performance time enforcement) and Christmas in the Park. Spirit and participation tend to fall off after orientation season — an open problem ASB wants incentive structures for. |
| **Athletics touchpoints** | ASB doesn't run athletics, but purchase orders for booster-funded (STABC) purchases originate on the ASB side — see the "Athletics" audit in `sths-site-audit.md`. |
| **Hours / leadership class** | Tracking student leadership hours (the "Period 5/6" leadership class rosters), attendance-linked awards, and — separately — ICC (Inter-Club Council) attendance, which today is untracked despite a >3-absences-risks-revocation rule. |

## Who the people are

| Person / body | Role | Contact |
|---|---|---|
| **Mac Pham** | Activities Director. The center of gravity for this whole project — see `pham-needs.md` for everything specific to him. | `phamma@esuhsd.org` |
| **Michelle Lopez** | Bank clerk. Owns the money side: issues POs, signs off on fundraisers, writes into a Google Sheet that isn't yet visible from Josh's Drive access (see `drive-inventory.md`, open item). | `lopezm@esuhsd.org` — **note:** the live school site's mailto link has a typo, `loopezm@` (extra "o"). Flagged in `sths-site-audit.md`. |
| **ASB exec** | Student executive officers who review and sign off on paperwork at the Wednesday ASB meeting. | — |
| **ICC** | Inter-Club Council — the club-officer body. Meets 6x/year; more than 3 absences risks a club's charter, but attendance isn't currently tracked anywhere. | — |

## Systems of record (how ASB actually keeps track of things today)

- **ASBWorks** — the official ledger / accounting system. Club account numbers live here
  (looked up via `bit.ly/sthsaccounts`); "encumbered" and "projected" balances are hand-read
  from it and copied onto paper forms. Balances to the public are biweekly PDF dumps, not
  live data.
- **ASB Google Drive** — organized by school-year folders. Current year's folder id is
  `1y_TFxMJ20dZjFUjOB12XJUTyzzYMlliT`. Holds RPO/fundraiser templates, minutes docs, charters,
  and the Paperwork Tracker sheet. Full inventory in `drive-inventory.md`.
- **Paperwork Tracker sheet** ("ASB Paperwork Tracker: 2026-2027", sheet id
  `1ISvQzuU8YpiSeLewx8TNuXueh3tr7XmOus0Hguat4Zg`) — the actual, currently-in-use
  spreadsheet Pham and the ASB exec update by hand for every RPO, fundraiser, club
  activation, and transfer. This is effectively the manual version of the product being
  built here. Full schema in `paperwork-workflows.md`.
- **GoFan / MySchoolCentral / BSN webstores** — third-party storefronts referenced in
  fundraiser paperwork (e.g., merchandise sales, ticketing). Fundraiser forms ask whether a
  webstore is being used and route webstore questions to Ms. Lopez.

## Systems mid-transition (not fully live yet)

- **Minga → Infinite Campus + Five Star Students.** Minga (the old check-in/ID tool) is
  being replaced by Infinite Campus (tutorial check-in/out) and Five Star Students (digital
  IDs). Both are still mid-setup on the district side. Full context in `pham-needs.md`.
