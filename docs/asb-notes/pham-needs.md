# Mr. Pham's Needs and Constraints

Mac Pham (`phamma@esuhsd.org`) is STHS's Activities Director and the center of gravity for
this whole project. This file collects everything specific to him and his constraints, drawn
from Granola meeting notes and Josh's notes. Sourced from the plan's "Context" section and
the appendix "Mr. Pham needs" section — nothing here is invented.

See also: [`what-asb-does.md`](./what-asb-does.md) ·
[`paperwork-workflows.md`](./paperwork-workflows.md) ·
[`drive-inventory.md`](./drive-inventory.md)

## The Wednesday grind

Paperwork review happens at the Wednesday 3pm ASB meeting, and the review sessions
routinely run **to 8pm**. This is the single biggest pain point the project is built around
— the paperwork pipeline (see `paperwork-workflows.md`) exists to make Wednesday sessions
faster and less error-prone, not to replace the meeting itself.

## The freshman club flood

Every year, a wave of freshman club submissions arrives, many overlapping in purpose (e.g.
multiple STEM/med-interest clubs). These need **duplicate scrutiny** — someone has to notice
"this is basically the same club as one that already exists" before it eats a Wednesday
session. Pham's stated goal is fewer, more active clubs, with the flood settling down over
roughly a two-year effect as duplicates get caught and merged or discouraged early.

## Calendar as source of truth + QR codes

Pham wants the **ASB calendar to become the school-wide source of truth** for events — not
one calendar among several. Alongside that, he wants **QR codes placed campus-wide** that
link to it. His ask, verbatim in spirit: QR codes should point to the calendar or to the
active-clubs directory — **active clubs only**, never the full historical list.

## Minga → Infinite Campus + Five Star Students

The old check-in tool, Minga, is being replaced by two district tools, both still mid-setup:

- **Infinite Campus** — handles tutorial check-in/out.
- **Five Star Students** — handles digital student IDs.

Neither is fully live yet. This project should not assume deep integration with either is
ready; treat it as a future integration point, not a dependency (also listed in the plan's
backlog).

## The row-105 form bug story

The old club info form had a long-standing bug at row 105 — described as "fudgy but
functional." It worked, but only in a fragile, hard-to-trust way. This is cited specifically
because **v1 of this app already fixes this whole class of bug** — the new club intake form
doesn't inherit the old spreadsheet's row-index fragility. It's a concrete example of the
kind of quiet reliability problem Pham has learned to route around by hand.

## Hard-copy audit requirement (3-year retention) → scan-and-index strategy

The district **requires physical hard copies of paperwork for financial audit purposes, kept
for up to 3 years.** This is a hard constraint, not a preference: paper cannot simply be
replaced by digital records. The strategy this project uses to respect that constraint while
still getting digital value:

1. Paper stays the legal artifact — forms are generated, printed, signed, and filed exactly
   as they are today.
2. Officers **scan the signed packet by phone** after signing.
3. The scan gets indexed and **completeness-checked** in-app (constitution on file? minutes
   with motion + votes? quotes attached? all required signatures present?) — flagging gaps
   for Pham to review, never deciding on his behalf.

This is Phase P3 in the build plan ("Scan ingestion + completeness check").

## Direct manual editing over AI intermediaries

Pham has voiced real concerns about AI reliability and has a clear preference: **he wants to
edit records directly himself, not go through an AI intermediary that edits on his behalf.**
This is a hard product constraint, not a style choice — it shapes the whole AI rollout
philosophy below.

## AI rollout philosophy: start narrow, evaluate, expand

Because of the direct-editing preference and reliability concerns, the AI rollout plan is
deliberately conservative:

- **Start with hours** (the lowest-stakes, most mechanical use case).
- **Evaluate** how that goes before touching anything else.
- **Expand** only after that trust is established.

Concretely in the build plan, this means AI is **assist-only everywhere** — it can prefill a
wizard, flag a missing quote in a scanned packet, help re-rank club recommendations, or
answer a Q&A widget question — but **it never edits a record, never auto-submits, and never
makes an approval decision.** Every AI-touched write path in the plan (Phase C) is explicit
about this.

## Inventory duplicate-purchase pain

A concrete, recurring cost: clubs sometimes buy the same supplies twice because nobody
checked what was already on hand — the example given is buying confetti twice, at roughly
**$100** wasted. The long-term fix under consideration (explicitly flagged as future work,
not this wave) is syncing Amazon/Walmart purchase history to catch duplicates automatically.
This is in the plan's backlog, not the current build.

## Christmas in the Park RPO as the pilot artifact

A real, still-needed RPO — **Christmas in the Park, minimum $500** — is used as the first
real document to run through the new paperwork pipeline (Phase B in the build plan). The
plan calls for showing Pham the generated PDF sample early and getting his written acceptance
before treating the pipeline as trustworthy for real paperwork. This is deliberate: it's a
real, currently-pending piece of work, not a synthetic test case, so it doubles as both a
pilot and a genuine deliverable for Pham.
