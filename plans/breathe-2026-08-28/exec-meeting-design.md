# Exec live-meeting mode — design (paper only)

Status: design only, no code written or implied to exist. Builds on the
existing status-only `PaperworkItem` (`src/lib/types.ts`). Answers the r5
adversarial-review gap: how the 5-person exec council + Mr. Pham actually
run a live meeting and turn a motion into a state change.

---

## Decision brief for Josh (read this, decide, move on — under 3 minutes)

**The question:** build `/exec` (live-meeting mode) next, or ship the
club-facing paperwork status tracker first? This doc does not answer it —
that's Decision 3, yours alone. Below is the strongest honest case for
each side, what each costs the other, and what would settle it.

### Case for status tracker first
Clubs are the loudest, most frequent pain point today: paperwork status
currently exists only as prose buried in whichever "ASB Meeting Minutes"
doc is current (there are two, both named that). A club-facing tracker is
smaller to build — it's a read view over `PaperworkItem`, which already
exists — and it's visible, so it demonstrates v2 progress fast. It also
doesn't touch the harder, unresolved PII question (Decision 2) at all,
since it stays fully status-only by construction.

### Case for exec live-meeting mode first
A status tracker is only as trustworthy as the data feeding it. Right
now nothing writes a decision the moment it happens — decisions live in
someone's head until minutes get typed up later, sometimes days later,
sometimes never for tabled items. Ship the tracker first and you're
building a nice window onto a room that's still empty: the tracker will
show `submitted` or `under_review` for items that were actually decided
in a meeting last week, because nothing captured that meeting. Exec-first
fixes the write path; tracker-first polishes the read path on top of a
write path that still doesn't exist.

### What each choice costs the other
- **Tracker first** costs you a second migration later: once exec-mode
  ships, `PaperworkItem.state` transitions start happening in a new place
  (the meeting flow) instead of wherever they happen today (manual admin
  edits, presumably). The tracker you ship now will show whatever the
  interim manual-update discipline produces — which is exactly the
  discipline that's failing today (see: empty PO-number column, unsynced
  RPO trackers).
- **Exec-first** costs you a visible win with clubs for one more cycle.
  Exec-mode is invisible to a club president; nothing changes for them
  until the tracker also ships. If the pressure is "clubs are angry now,"
  exec-first doesn't relieve that pressure this month.

### What would settle it
- If Mr. Pham (or whoever currently updates `PaperworkItem.state`) is
  already updating state promptly and reliably by hand, tracker-first is
  low-risk — the data it displays is trustworthy today. Ask him.
- If state updates are currently backlogged, batched, or forgotten after
  meetings (the pattern the RPO/PO-number history suggests), tracker-first
  will just make the staleness visible to clubs instead of invisible,
  which could be worse than the current silence.
- A one-meeting trial: watch how state actually gets updated after the
  *next* real exec meeting, with no new tooling. If it's still prose in
  minutes days later, that's the strongest possible evidence for
  exec-first.

---

## 1. Agenda building

Both auto-queue and Pham-curation, because Pham wants direct manual
control (stated constraint) but a fully manual agenda reintroduces the
"item forgotten for months" failure this is meant to fix.

- **Auto-queue (default):** every `PaperworkItem` in state `submitted` is
  eligible for the next meeting's agenda automatically, oldest first.
- **Carryover (automatic, not optional):** every item in state `tabled`
  with an open action item is pulled onto the next meeting's agenda
  automatically, above the auto-queued new items (see §4).
- **Pham curation (a pass, not a rewrite):** before the meeting, Pham can
  reorder, defer an item out of this meeting (e.g. advisor asked for more
  time — this does not change `PaperworkItem.state`, it just skips the
  item this cycle), or pull in an item that isn't yet `submitted` (rare,
  e.g. an urgent verbal request) as a walk-on.
- Agenda is built and frozen once the meeting starts. Walk-on items added
  *during* the meeting are allowed (see §5 self-critique — this is one of
  the open questions) but are visually distinguished from the pre-built
  agenda.

## 2. In-the-room flow

**One driver, no laptops per exec member.** A single device (Pham's,
typically) runs meeting mode; it can optionally be mirrored to a
projector for the room to see, but nothing requires exec members to have
a device open. This is the load-bearing design choice for "without
laptops interrupting discussion" — the room discusses out loud, one
person's screen is the record-keeping surface, everyone else just talks
and votes by voice or show of hands.

**One card, one item, three big buttons.** The screen shows exactly one
agenda item at a time: title, type, one-line context (who submitted it,
when), and three buttons: **Approve / Table / Reject**. No scrolling, no
menus, during discussion.

**Timing budget per item (target ≤10s to log, independent of however
long the discussion itself took):**
- **Approve:** one tap. ~2 seconds. This is the common case and it's
  designed to be the fastest.
- **Reject:** one tap, then a required reason picked from a short chip
  list (Duplicate / Policy conflict / Withdrawn by club / Other-brief-note)
  — chips, not typed text, to stay fast. ~5 seconds.
- **Table:** one tap, then two required quick-picks: a reason chip
  (Budget unclear / Needs advisor signature / More info needed /
  Scheduling conflict / Other) and an action item, which defaults to
  "submitter follows up" with due date = next meeting, both editable
  inline with one more tap if the default is wrong. ~8-10 seconds if the
  default holds, more only if someone actually wants a non-default
  assignee — that's an acceptable cost since Tabled is inherently the
  case that needs a little more structure (it's also the state the
  earlier draft got wrong by allowing silent regression to Draft).

Every button press advances immediately to the next agenda item — no
confirmation dialog. Corrections happen through §5's correction path, not
by blocking forward progress.

## 3. Vote/decision recording

Stored (status-only, no new PII):
- The outcome (`approved` / `tabled` / `rejected`).
- Who presided over the meeting (a single `officers` reference for the
  whole meeting, not per-item — this is a role, not a name-per-vote).
- Method: `consensus` (default — no formal count taken, voice/room
  agreement) or `show_of_hands` with an aggregate tally (yes/no/abstain
  **counts only**, never which named officer voted which way — recording
  individual votes by name is a PII/political-sensitivity step this
  design deliberately does not take; flag as contingent-on-Decision-2 if
  that ever changes).
- Timestamp, and which agenda item / meeting it belongs to.
- Reason chip + action item, when the outcome is Tabled or Rejected.

Stays in Drive-based minutes only (not duplicated into the app):
- Discussion content — who said what, debate substance, side comments.
- Any narrative not reducible to the fields above.

This keeps the boundary the background material already sets: STASB is a
status index, Drive is the record of what was actually said.

## 4. Tabled-item lifecycle

- A Tabled decision requires (enforced by the UI, not optional) a reason
  chip and at least one action item: description, an assignee (an
  `officers` reference — a real person, per the "no shared logins"
  finding), and a due point (default: "by next meeting").
- The `PaperworkItem` itself moves to state `tabled`. It is not touched
  again by hand — the next meeting's agenda-build step (§1) finds it
  automatically via "tabled + has an open action item" and puts it back
  on the agenda, tagged as a carryover so the room can see at a glance
  "this came back."
- When the item is decided again (approved/tabled-again/rejected), the
  prior action item(s) are marked resolved (not deleted) and, if
  tabled-again, a new action item is required same as before. This keeps
  a visible chain: table → (miss a cycle or two) → table again → approve,
  each with its own dated reason.
- Nothing here requires exec members to track their own action items
  outside of what they already do — if they coordinate "did you finish
  that thing" over iMessage, that's unaffected; the app is the record of
  *that an* action item exists and its due point, not the coordination
  channel for getting it done.

## 5. Failure modes

- **Exec member absent.** Attendance (which `officers` were present) is
  recorded per meeting, not per item. A quorum rule gates whether
  decisions made are valid at all (exact quorum threshold is a bylaws
  question — see self-critique). If quorum isn't met, the driver can
  still run the agenda for discussion, but items stay in their current
  state rather than getting a recorded decision — no vote is logged
  without quorum.
- **Wifi down mid-meeting.** Meeting mode is local-first: taps are queued
  on-device (not lost) and sync when connectivity returns; the UI shows a
  visible "N decisions pending sync" indicator rather than pretending
  success. If the device itself is unusable (not just offline), the
  paper fallback is a printed one-page agenda with the same three
  checkboxes (Approve/Table/Reject) plus a reason line per item, entered
  into the app by hand afterward — this is a deliberate degrade path, not
  a redesign, so it doesn't need separate tooling.
- **Decision entered wrong.** Never edit or delete a recorded decision.
  A correction is a new record referencing the original (mirrors the
  `AuditEvent` discipline already used on the hours side): who corrected
  it, when, what the previous vs. new outcome was, and why. The
  `PaperworkItem.state` reflects the corrected outcome going forward, but
  the original decision row and the correction row both remain queryable
  — the vote trail is never erased, only appended to.

## 6. Data model delta (names and fields only — no SQL, no code)

Builds on the existing `officers` concept (real people linked to clubs,
from the background material) and the existing `PaperworkItem`. New:

- **`meetings`** — id, date, presidedBy (officers ref), attendees
  (officers refs present), quorumMet (bool), minutesDriveUrl (link to the
  Drive doc that holds the actual narrative minutes), createdAt.
- **`agenda_items`** — id, meetingId, paperworkItemId, order,
  carriedOverFromMeetingId (nullable — set when this is an automatic
  tabled-item resurface), isWalkOn (bool), addedBy, createdAt.
- **`decisions`** — id, agendaItemId, outcome (approved / tabled /
  rejected), method (consensus / show_of_hands), tally (nullable —
  {yes, no, abstain} counts only, never names), reasonCode (nullable,
  required by the UI when outcome is tabled or rejected), enteredBy,
  enteredAt, correctedBy (nullable, set if superseded).
- **`corrections`** — id, decisionId, correctedBy, correctedAt,
  previousOutcome, newOutcome, note. Append-only; never overwrites the
  original `decisions` row.
- **`action_items`** — id, paperworkItemId, decisionId (the tabled
  decision that created it), description, assigneeOfficerId, dueMeetingId
  (nullable, references a future `meetings` row once scheduled), status
  (open / done), resolvedByDecisionId (nullable — set when a later
  decision resolves this action item), createdAt.

No new PII fields anywhere in this list — `officers` references are
existing identity, not new personal data collection, and nothing above
stores a phone number, signature, or free-text personal note. If a future
iteration wants named per-officer vote tallies, that is explicitly
contingent on Decision 2 (district PII sign-off) and is not part of this
design.

---

## What this design still doesn't answer

- **Quorum threshold is undefined.** "Exec member absent" gates on
  quorum, but this doc doesn't say what quorum is (3 of 5? 4 of 5 plus
  Pham always required?) — that's a bylaws question this design punted
  on rather than answered.
- **Who is allowed to drive the meeting-mode device is unresolved.**
  Assumed to be Pham by default, but if a student officer (e.g.
  secretary) drives instead, this design doesn't specify whether that
  requires a `staff` account or whether student exec members get their
  own login tier — that ties into the still-unfinished `officers`-to-
  `Account` linkage the background material only gestures at.
- **Walk-on items mid-meeting are allowed but under-specified.** The
  design permits adding an item that wasn't pre-submitted, but doesn't
  say what happens if that item has no corresponding `PaperworkItem` yet
  (does the driver create one on the spot, with what minimum fields?).
- **Post-meeting disputes aren't designed.** If a club believes the
  recorded outcome doesn't match what actually happened in the room, this
  doc has a technical correction path (§5) but no process for *who
  decides* a correction is warranted, or a deadline for raising one.
- **Consensus-by-default may under-record real dissent.** Storing only
  aggregate tallies (or nothing at all, for consensus) means a genuine
  split vote with no formal count leaves no trace that anyone objected —
  acceptable for the stated PII constraint, but worth flagging as a real
  tradeoff, not a non-issue.
- **Carryover ordering across multiple missed cycles isn't specified.**
  If several tabled items each carry over for two or three consecutive
  meetings, this design doesn't say how they're prioritized against each
  other or against new submissions — "oldest carryover first" is implied,
  not stated as a rule.
- **Retention/purge policy is untouched.** Meetings, decisions, and
  corrections accumulate forever in this design; whether district
  records-retention rules require (or forbid) purging old meeting rows
  after some period is not addressed.
