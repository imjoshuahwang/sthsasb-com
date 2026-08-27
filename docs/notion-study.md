# What Notion actually does, and 28 of Mr. Pham's problems it points at

Written 2026-08-26. Two halves: a study of Notion's design (not its feature list
— its *shape*), then the problems ASB actually has, each mapped to a mechanism
rather than a wish.

---

## Part 1 — Notion, structurally

### The one idea

**Everything is a block.** A paragraph, a heading, an image, an embedded
database, a whole page — all the same primitive: an addressable node with a
type, content, and children. That single decision produces almost everything
else people like about Notion:

- Any block can be dragged anywhere, including into a different page.
- Any block can be linked to directly, so a URL can point at a sentence.
- A page is just a block whose children are blocks, so "page" and "content"
  are not different kinds of thing and there is no import/export boundary
  between them.
- A new block type (a toggle, a callout, a synced block) composes with every
  existing one for free.

The lesson is not "build a block editor". It's that **one well-chosen primitive
beats a feature list**, because the combinations come for free and the mental
model stays one sentence long.

### The second idea: a database is a collection of pages

A Notion database is not a table. It's a set of *pages* that share a schema —
each row opens into a full document. This matters more than it sounds:

- The row has structure (typed properties: date, select, person, relation,
  formula, rollup) **and** unstructured room (the page body).
- Structure is what you filter and count by. The body is where the actual
  reasoning lives — the discussion, the photo of the receipt, the reason it
  was tabled.
- Spreadsheets force you to choose. A cell that has to hold "tabled because
  the club activation form was never filed, Joe is chasing Ms. Galendez, revisit
  meeting #5" is a cell that breaks every filter in the column.

**Every ASB paperwork item is exactly this shape.** An RPO has typed fields
(club, amount, meeting, status) and a story (why it's stuck, who's chasing it,
what changed). The current tracker only has the fields; the story lives in the
minutes doc, unlinked.

### The third idea: views are cheap, data is singular

One database, many saved views: table, board grouped by status, calendar keyed
on a date property, gallery, timeline. Each view carries its own filters, sorts,
grouping and visible properties. Nobody copies data to get a different look at
it.

This is the direct answer to **three unsynced RPO trackers**. Three trackers
exist because three people wanted three different cuts and a spreadsheet's only
mechanism for "different cut" is "different file". Views make that impulse
harmless.

### The fourth idea: relations and rollups

A relation is a typed link between two databases. A rollup reads through it and
aggregates. `Club → RPOs → sum(amount)` is a property, not a report you
generate.

For ASB this is the whole game:
- Club → Activation status. An RPO from a club with no approved activation is a
  guaranteed table. Today that's caught by a human remembering; as a relation
  it's caught by a filter.
- Club → Fundraisers → count. Club → Transfers → net.
- Student → Signups → Hours → sum, scoped to a semester.

### The fifth idea: templates encode process

A database template is a pre-shaped page. "New meeting" stamps out the entire
agenda — call to order, previous minutes, officer updates, activations, RPOs,
fundraisers, transfers, adjournment — with the boilerplate already written and
the tables already embedded.

The ASB minutes are *already* a rigid template. Every meeting reads: call to
order → approve previous minutes → class officer updates → exec council updates
→ activities director updates → activations → RPOs → fundraising → transfers →
adjourn, each with motion/second/discussion/vote/carries. It is a form being
retyped by hand, once a week, forever.

### The sixth idea: the surface is quiet until you ask

A new Notion page is a blinking cursor. Type `/` and the menu appears. `⌘K`
finds anything. Hover reveals the drag handle. No toolbars, no palettes, no
inspector panels. **The interface is summoned, not resident.**

This is the aesthetic bet worth copying most directly: an activities director's
screen should be mostly content, with the controls a keystroke away rather than
a permanent border of buttons.

### The seventh idea: no save button

Every keystroke is committed. There is no draft/published split inside a page,
no "are you sure you want to discard". The system's job is to never lose your
work, not to ask you to confirm that you meant it.

### What Notion is bad at, and why it matters here

Honest accounting, because copying the weaknesses would hurt:

1. **Performance at scale.** Large databases with many rollups get slow. ASB's
   volumes are tiny, so this doesn't bite.
2. **Permissions are page-shaped, not row-shaped.** You cannot easily say "club
   presidents see their own club's RPOs and nobody else's". For a school with
   student PII, that is disqualifying on its own — it's the single strongest
   argument that ASB needs a purpose-built app rather than a Notion workspace.
3. **Offline is weak.** A gym with no wifi is a real place.
4. **It's a construction kit, not a product.** Somebody has to build and
   maintain the workspace. When that person graduates, it rots. ASB has already
   watched four coordination tools lose to iMessage; a tool that requires
   ongoing authorship will lose too.
5. **Databases don't enforce workflow.** Nothing stops a row from jumping from
   Draft to Approved. ASB paperwork genuinely needs a state machine with rules —
   an already-approved item must not be silently withdrawn back to draft,
   because that erases an exec vote.

**Conclusion for sthsasb.com:** take Notion's *shape* (one primitive, many
views, relations, templates-as-process, summoned UI, no save button) and reject
its *positioning* (a kit you must assemble, page-level permissions, no enforced
workflow). Ship the opinionated version, pre-assembled, with the state machine
built in.

---

## Part 2 — 28 problems Mr. Pham actually has

Sourced from the STHSASB@gmail.com Drive (paperwork tracker, official + draft
minutes, club information sheets, charter PDFs), the club-forms forensic audit,
and the v1 research wave. Each is a problem *observed*, not imagined.

Status key: **[shipped]** in this branch · **[designed]** specified, not built ·
**[open]** no answer yet.

### Money

**1. Three unsynced RPO trackers describe the same purchases.**
Three files, three shapes, no authority between them. Whoever asks gets a
different number depending on which they open.
→ *One RPO record with saved views.* The tracker becomes one dataset; "by
meeting", "by club", "tabled only" are views of it, not copies. **[shipped]** —
`/admin/paperwork` is a single index with kind/status filters over the merged
tracker.

**2. The PO-number column is empty on every approved RPO.**
The real PO numbers live only in the district finance clerk's separate sheet.
Anyone reading the ASB tracker sees a blank and concludes nothing happened.
→ *Show the gap as a first-class number instead of a blank cell.* **[shipped]** —
the Paperwork tab counts "Missing PO #" and states plainly where the real
numbers live. Pulling them across needs the clerk's sheet shared with
STHSASB@gmail.com. **[open]** — that's a permission request, not a code change.

**3. Approved money and spent money are never reconciled.**
$81k+ of RPOs were approved across four meetings this year. Nothing tracks which
were actually purchased.
→ *Add a `spent` state after `approved` with the receipt attached.* **[designed]**

**4. Reimbursement receipts are chased by text message.**
Mr. Pham is himself the reimbursee on six 2026-27 RPOs. He is chasing his own
paperwork.
→ *A receipt slot on the RPO record and an automatic nag at 14 days.* **[designed]**

**5. Fundraiser cash-box, card-reader, inventory and deposit checkboxes are
blank on every row.**
Those four columns are the district's audit trail and they are 100% unfilled.
→ *Make them a four-step checklist on the fundraiser record that visibly blocks
"complete", rather than four columns nobody scrolls to.* **[designed]**

**6. Club money transfers have no paper trail beyond one line in the minutes.**
"ASB → Football, $10,000, repaying loan" is a five-figure movement recorded as a
table row in a Google Doc.
→ *Transfers as records with both clubs related, so each club's page shows its
own history.* **[shipped]** as an index, **[designed]** as a relation.

### Paperwork flow

**7. "Tabled" reasons exist only as prose inside whichever minutes doc is
current.**
Three Media Journalism RPOs worth $9,000 are tabled for "no club activation
form". Nothing surfaces that as a blocker.
→ *`tabledReason` is a field, and tabled items are one click from the
dashboard.* **[shipped]**

**8. Club activation silently gates everything else.**
No activation → RPOs table, fundraisers table. The dependency is real, enforced
by memory, and discovered at the meeting.
→ *Relate RPOs to their club's activation status and warn at submission, not at
the meeting.* **[shipped]** — `src/lib/clubs.ts` joins the paperwork index to
the club info forms over a normalised club name, and classifies each account as
club / athletics / ASB so only the rows that can actually be tabled are flagged.
`/admin/clubs` is the standing (activated, tabled, not in the index) with the
money each club has on the line; every pending row on `/admin/paperwork` says
on its face that it will be tabled and why; the dashboard carries the count.
Deliberately not a verdict: the activation index only covers the meetings
transcribed so far, so the copy says "not in the index", not "never filed".

**9. There is no submission surface at all.**
Clubs submit into a void — no confirmation, no status, no idea when it'll be
heard.
→ *A submission form that returns a tracked record with a state.* **[designed]**

**10. The paperwork state machine has a hole.**
A club could withdraw an already-approved item back to draft and erase an exec
vote with no trace.
→ *Withdrawal allowed only before review starts.* **[designed]**

**11. Two different documents are both called "ASB Meeting Minutes".**
Plus a third titled "DRAFT — ASB Unofficial Meeting Minutes". Nobody can tell
which is authoritative from the name.
→ *One canonical meetings index that links out to the real doc.* **[shipped]** —
`/admin/paperwork` lists meetings with links; Google stays the editor.

**12. The agenda is assembled by hand each week from four trackers.**
→ *Generate the agenda from everything in `submitted` state.* **[designed]**

**13. The minutes are retyped from scratch every meeting.**
The same eight sections, the same motion/second/vote boilerplate, every time.
→ *Template the meeting; fill the tables from the records.* **[designed]** — the
closest thing to Notion's "template stamps out process".

**14. Nobody has designed how a live meeting is actually run.**
Five people approve or table 30 items in the room. There is no screen for that.
→ *A meeting mode: one item at a time, approve/table with a required reason.*
**[open]** — flagged as the next design task, deliberately not guessed at here.

### People and hours

**15. Attendance verification is manual and skippable, and skipping it silently
denies hours.**
Signing up awards nothing. If nobody checks the box, the student worked for free
and won't find out for weeks.
→ *An end-of-day screen with one list, two buttons per student, and an
"everyone showed" bulk action; unverified past shifts follow you forward until
they're cleared.* **[shipped]** — `/admin/today`.

**16. Students don't know signup ≠ hours.**
→ *Say it on the card, in My Hours, and call out "awaiting sign-off" by name
with a count.* **[shipped]**

**17. There is no roster metadata, so no targeting is possible.**
Grade, leadership period, officer seat, clubs — none of it exists anywhere
queryable. "Get me the 5th-period officers" is a memory exercise.
→ *A roster record with those fields, editable inline.* **[shipped]**

**18. "Who has zero hours" is unanswerable.**
→ *A dashboard tile that is itself the filtered list.* **[shipped]** — 32 of 40
in the seed data, one click away.

**19. Finding a student requires knowing how the data is filed.**
→ *Search that takes sentences.* **[shipped]** — "seniors in 5th with no hours"
parses to grade 12 + period 5 + zero-hours, locally, with the parse echoed back
in plain language so a wrong read is visible.

**20. Staff and chaperone hours have nowhere to live.**
Advisors work games and nothing records it.
→ *A separate staff-hours ledger: flat count, no goal, no leaderboard.*
**[shipped]**

**21. Students ask "how many hours do I have" in person, constantly.**
→ *Self-serve My Hours, a printable record for scholarship applications, and a
one-line answer from Gatsby.* **[shipped]**

**22. Password resets are hallway conversations.**
→ *A request queue with approve/deny and a required message to the student,
pre-filled with the district default-password wording.* **[shipped]**

### Delegation and coordination

**23. Delegation lives in memory and in group chats Mr. Pham isn't in.**
→ *Tasks with a day, named people, and an explicit accept/decline that lands on
the student's own dashboard.* **[shipped]**

**24. There is no record that anyone agreed to anything.**
"I thought you had it" is unfalsifiable today.
→ *`acceptedBy` / `declinedBy` on every task, visible on the board.* **[shipped]**

**25. iMessage has beaten four replacement attempts.**
→ *Don't try to replace it.* Messaging here is scoped to the asks that need Mr.
Pham — which are exactly the ones currently buried in chats he can't see.
**[shipped]**, narrowly on purpose.

**26. Officers and advisors can't self-serve, so everything routes through one
person.**
→ *Staff-level access to attendance, hours and rosters — not admin-only.*
**[shipped]** — every `/admin` mutation gates on staff, not on two hard-coded
addresses.

### Time and memory

**27. There is no central calendar, so clashes are found by collision.**
Shift dates, fundraiser windows, meeting dates and task deadlines live in four
places.
→ *One month grid carrying all of them.* **[shipped]** — `/admin/calendar`.

**28. There is no answer to "what did we do on October 3rd", and no handover.**
Each year's team starts from zero because the record is scattered across docs
nobody inherits.
→ *A day view backed by the audit log, the calendar and the minutes index; and
an end-of-year export.* **[designed]** — the audit log and calendar exist and
are the raw material; the day-shaped read of them is the next build.

---

## What to build next, in order

1. ~~**Club → activation relation** (#8).~~ **Shipped.** See #8 above. The one
   thing it still can't do is close the loop — it names the clubs that need an
   activation but has nowhere to send them, because there is no submission
   surface (#9).
2. **Meeting mode** (#14). The one surface with no design at all, blocking any
   real paperwork rollout.
3. **Agenda + minutes generation** (#12, #13). Turns a weekly hour of retyping
   into a click, and is what makes ASB *want* to keep the records current.
4. **Receipt + spent reconciliation** (#3, #4). The district-audit story.
5. **The day view** (#28). Cheap now that the audit log and calendar exist.

## The one thing to decide before any of this

Storing student PII (phone numbers, emails, photographed signatures) on a
non-district site needs the district's sign-off. Hours tracking doesn't have
this problem — a name and an hours count is not sensitive in the way a signature
is. **The paperwork features do.** Either get it cleared, or scope paperwork to
status-tracking with no new PII until it is. That is a decision, not an
engineering task.
