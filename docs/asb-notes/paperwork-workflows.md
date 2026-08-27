# Paperwork Workflows — the Real-World Lifecycle

This is the ground-truth walk-through of how ASB paperwork actually moves today, from a
club's idea to a check in hand — and how the app's data model maps onto it. Everything here
comes from the research dossier (Drive ground truth + the four site vertical audits); where
the dossier didn't have an answer, that's noted rather than guessed.

See also: [`what-asb-does.md`](./what-asb-does.md) · [`pham-needs.md`](./pham-needs.md) ·
[`drive-inventory.md`](./drive-inventory.md)

## The four kinds of paperwork

| Kind | What it's for |
|---|---|
| **RPO** (Request for Purchase Order) | The standard "we want to spend club money on something" request — vendor purchase, reimbursement, or Amazon order. |
| **Fundraiser** | A request to run a fundraising activity (sale, event with merchandise, webstore, etc.), including cash-handling logistics. |
| **Transfer** | Moving funds between accounts (e.g. between clubs, or within a club's sub-accounts). |
| **Club activation** | The paperwork that makes a club official for the year — gates whether the club appears on the active-club list at all. |

The live Paperwork Tracker sheet has one tab per kind (RPO, Fundraising, Club Activation,
Transfer) — see `drive-inventory.md` for the sheet id and tab-by-tab column layout.

## The paper loop (how a request physically moves)

This is the real, current-day path a piece of paperwork takes, door to door:

1. **Minutes required first.** The club's own meeting minutes (with motion, second, and
   votes recorded) must exist before a request can be submitted — no minutes, no request.
2. **Form doc filled out.** Officer fills in the RPO or fundraiser form (see field lists
   below) from a Drive template.
3. **Print.** The filled form is printed — paper is the artifact of record.
4. **Blue lockbox outside Room 803, by Thursday lunch.** The physical drop-off deadline.
   Missing it means waiting for the next week's meeting.
5. **Wednesday 3pm ASB meeting.** The exec reviews everything dropped in the lockbox. This is
   the session that routinely runs to 8pm (see `pham-needs.md`).
6. **Email verification.** Follow-up/confirmation happens over email.
7. **Admin signature.** An administrator signs off.
8. **Finance clerk.** Ms. Lopez processes the approved, signed request — this is where a PO
   gets issued.
9. **Checks cut Fridays 2:15pm.** The end of the line — money actually becomes available.

End to end, this loop runs **about 8 days** from drop-off to check. Visibility into where any
one request sits, today, is **two booleans** in a spreadsheet (Approved / Tabled) — see "the
twin-boolean problem" below for why that's a real limitation.

## RPO form — exact fields

From the real Drive RPO template:

- Payment type: **vendor check** / **reimburse** / **Amazon (routed through `phamma@`)**
- Vendor name, address, phone
- ASBWorks account # (looked up via `bit.ly/sthsaccounts`)
- Encumbered balance + projected balance (hand-entered, read off ASBWorks)
- Line items — the paper template caps at **4 rows**
- Tax / shipping / not-to-exceed amount
- Delivery method
- Officer + advisor signatures
- Attached minutes (must show motion, second, and votes)
- Admin approval block: **Exec Officer** / **Activities Director** / **Administrative**

The app's Phase B design deliberately removes the 4-row paper cap — **unlimited line items**
with computed tax/shipping/not-to-exceed — while still rendering back down to the district's
2-page paper layout (with blank wet-signature lines and an overflow continuation sheet) for
printing, since paper remains the legal artifact per the audit requirement.

## Fundraiser form — exact fields

- Details / location / dates
- Merchandise + price + vendor
- Webstore: yes/no (webstore questions route to `lopezm@`)
- Cash box + float amount
- Revenue / budget / actual
- Inventory count-in, due **within 1 business day**

## The Paperwork Tracker sheet's columns

**RPO tab:** Meeting #, Date, Approved, Tabled, Club–Reimbursee, Amount, Purpose, Notes, ASB
Label #, PO #, Open/Closed.

**Fundraising tab:** everything in the RPO tab, plus Type, Dates, Location, Cash Box, Card
Reader, Inventory completed, Deposited on time.

**Club Activation tab:** tracks ~36 activated clubs, including tabled reasons where relevant.

**Transfer tab:** exists as its own tab in the tracker; the dossier doesn't specify its exact
column layout beyond the shared RPO-style columns.

### The twin-boolean problem

The tracker's status model is two separate checkboxes — **Approved** and **Tabled** — per
row. Nothing in a spreadsheet stops both from being TRUE at once, and neither column captures
the finer-grained states that actually matter in practice (has it been signed yet? has a PO
been issued? has the check been cut?). A real example from the tracker: a **Media
Journalism $3,000 RPO was tabled "for not having a club activation form on file"** — that
kind of structured reason has nowhere reliable to live in a two-boolean model. This is the
concrete problem the app's single status enum (below) is designed to fix.

## Compliance rules to encode

These are hard money/process rules pulled directly from the site audit and Drive research:

- **80/20 carryover** — a rule governing how much of a club's balance can roll over year to
  year (exact threshold mechanics not detailed further in the dossier; encode the 80/20 split
  as given).
- **No gift cards.**
- **No crowdfunding.**
- **No inter-club loans.**
- **Receipts due within 7 days** of purchase.
- **Purchase only after approval** — money can't be spent before the paperwork clears.
- **Deposit within 1 business day** of a fundraiser (matches the tracker's "Deposited on
  time" column).
- **Food-handler card** required for anything involving food handling.
- **Week-prior submission** — paperwork needs to go in a week ahead of when it's needed,
  consistent with the Thursday-lockbox / Wednesday-meeting cadence.

In the app's Phase B design, structural violations of rules like "no activation on file" or
"no minutes with motion/votes" **hard-block** submission; keyword-triggered concerns like
gift cards, crowdfunding, high-risk fundraisers, or inter-club loans **warn only** — they
don't stop the officer, they flag it for exec/Pham review.

## How the app's status enum maps onto all of this

The real state machine lives in code at
[`src/lib/paperwork/state.ts`](../../src/lib/paperwork/state.ts) — this section is a plain-
language walkthrough of it, not a duplicate spec; if the two ever disagree, the code wins.

All four kinds share **one status enum**, replacing the tracker's twin booleans:

```
draft → submitted → on_agenda → approved | tabled → signatures → labeled
      → po_issued → check_cut → closed
                                            (withdrawn is reachable from most early states)
```

Not every kind walks the full path — the code models this per-kind:

- **RPO** — the full path above, start to finish: draft → submitted → on_agenda →
  approved/tabled → signatures → labeled → po_issued → check_cut → closed.
- **Fundraiser** — same shape through `labeled`, then goes straight to `closed` (no separate
  PO-issue / check-cut step in the model).
- **Transfer** — draft → submitted → on_agenda → approved/tabled → labeled → closed (skips
  the `signatures` step).
- **Club activation** — same shape as transfer: draft → submitted → on_agenda →
  approved/tabled → labeled → closed.

Shared behavior across all kinds:

- From `on_agenda`, a request can go to `approved` or `tabled` — tabling requires a
  **structured reason** (`no_activation_form`, `missing_minutes`, `missing_quotes`,
  `insufficient_info`, or `other` with a note). This directly fixes the Media Journalism
  example above — "no club activation form" is now a real, queryable value, not a comment
  buried in a Notes column.
- From `tabled`, a request can move back to `on_agenda` (re-agenda'd for a future meeting) or
  `submitted` (officer revises and resubmits).
- Most pre-approval states (`draft`, `submitted`, `on_agenda`, `tabled`) can be withdrawn.
- Certain transitions require a specific field before they're allowed: moving to `on_agenda`
  needs a meeting number; `tabled` needs the structured reason above; `labeled` needs an ASB
  label number; `po_issued` needs a PO number.

### The "can you spend money now?" pill

This is the plain-English question Pham and officers actually ask, and the code computes it
directly (`moneyUsable()`):

- **RPO** — money usable once `po_issued`, `check_cut`, or `closed`.
- **Fundraiser** — money usable once `labeled` or `closed`.
- **Transfer** — money usable only once `closed`.
- **Club activation** — usable (i.e. the club can act on its activation) once `labeled` or
  `closed`.

This becomes a single green/red pill in the UI — "yes, spend now" vs. "not yet" — instead of
making anyone re-derive it from two checkboxes.

### Stage checklist (the detail-view pills)

For RPOs and fundraisers specifically, the detail view shows a checklist that mirrors how
Pham and officers actually think about progress: Submitted → Reviewed at ASB meeting → Exec +
admin signed → (RPOs only) Ms. Lopez issued the PO → (RPOs only) Check ready (Fridays
2:15pm) → Money usable. Each line lights up once that stage is reached.
