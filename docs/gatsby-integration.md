# Gatsby bridge — work order for repointing hours.py

Audience: whoever repoints the Telegram bot (`.abby/hours.py` / `.abby/abby.py` in the
vault repo) at this app instead of writing straight to markdown ledgers. This app never
touches the vault; the vault repo is expected to make outbound HTTP calls to the routes
below. Nothing in `.abby/*.py` was changed as part of this work — this file is the spec
for that follow-up.

## Why this exists

Today `hours.py` is both the interface *and* the database: every signup, check-in, and
correction is a read-modify-write against `40 Operations/Hours/<Name> Hours.md`, and
`totals()` sums those rows itself. Once students can also sign up for the same shifts on
the web (sthsasb.com), that stops being safe — two systems each keeping their own ledger
of the same fact (hours earned) will drift, and drift on a number attached to a grade
requirement is exactly the failure the vault's own `AGENTS.md` warns about ("never
summarize away a conflict... keep both and flag it" — except here there'd be no flag,
just two different answers to "how many hours do I have"). `hours.py`'s own module
docstring already states the local version of this rule: *"the row is the source of
truth; nothing here caches a running total... because a cached number can drift from the
rows behind it."* The fix below is that same rule, applied one level up: once a signup or
an hours total can be asked of this app, the vault ledger must stop being an independent
answer to the same question.

## Auth

Every route requires:

```
Authorization: Bearer <GATSBY_SHARED_SECRET>
```

- `GATSBY_SHARED_SECRET` unset or empty on this app's side -> every route returns
  **503** `{"error": "bridge not configured"}`. This is deliberate: the bridge never
  falls open. Set the same value in both this app's environment and wherever the vault
  process reads its secrets from (e.g. `.abby/.env` or however `abby.py` currently loads
  `ABBY_WAKE_WORDS`-style config).
- Missing header, wrong scheme, or wrong token -> **401** `{"error": "unauthorized"}`.
- All error responses use the same envelope: `{"error": "<message>"}`.

## Endpoints

Base URL is whatever this app is deployed at, e.g. `https://sthsasb.com` (or
`http://localhost:3204` in dev).

### `GET /api/gatsby/opportunities`

Open shifts/events, with live counts. This is what answers "what's available" before a
signup — the equivalent of `bankable_days()` plus the actual roster of things a student
can put themselves down for, except sourced from the same `Opportunity` records the web
site shows, not a rule note.

```bash
curl -s https://sthsasb.com/api/gatsby/opportunities \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET"
```

Response `200`:

```json
{
  "opportunities": [
    {
      "id": "op_1003",
      "title": "Club Rush Setup",
      "description": "Set up tables and signage...",
      "location": "Quad",
      "startsAt": "2026-08-28T18:30:00Z",
      "endsAt": "2026-08-28T20:00:00Z",
      "capacity": 12,
      "hoursValue": 1.5,
      "color": "#e8590c",
      "status": "open",
      "confirmedCount": 0,
      "waitlistCount": 0,
      "spotsLeft": 12
    }
  ]
}
```

Only `status: "open"` opportunities are returned — draft/scheduled/closed/archived ones
are hidden, same as the public signup page.

### `POST /api/gatsby/signup`

```json
{ "studentEmail": "atran12@students.esuhsd.org", "studentName": "Alex Tran", "opportunityId": "op_1003" }
```

```bash
curl -s -X POST https://sthsasb.com/api/gatsby/signup \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"studentEmail":"atran12@students.esuhsd.org","studentName":"Alex Tran","opportunityId":"op_1003"}'
```

Response `200` — a `ResolvedSignup`, which is where "confirmed" vs "waitlist" and the
position come from:

```json
{
  "signup": {
    "id": "su_10ab",
    "opportunityId": "op_1003",
    "studentEmail": "atran12@students.esuhsd.org",
    "studentName": "Alex Tran",
    "state": "active",
    "slot": "confirmed",
    "position": 3,
    "createdAt": "2026-08-24T23:59:00Z"
  },
  "opportunity": { "...": "the OpportunityWithCounts this signup is for" }
}
```

Errors: `400` missing/invalid fields, `404` opportunity not found, `409` opportunity
isn't `status: "open"`. This is the same `db.signUp()` every web signup goes through — a
Gatsby-sourced signup is byte-for-byte the same `Signup` row a web one would produce
(the source isn't tagged anywhere, by design: "signed up" doesn't need to remember
which door someone walked through).

### `POST /api/gatsby/cancel`

```json
{ "signupId": "su_10ab", "studentEmail": "atran12@students.esuhsd.org" }
```

Cancels as the student (`actor = studentEmail`, `asAdmin: false`) — mirrors
`hours.py`'s own rule that a check-out can only be closed by whoever opened the
check-in. Response `200 {"ok": true}`, or `403` if the signup isn't that student's.

**Known rough edge, not a bug to "fix" so much as a constraint to know about:** this
app's data layer (`src/lib/data/index.ts`) has no `getSignup(id)` — only
`listSignupsForStudent(email)`, which returns a student's *active* signups. The 403 path
covers three cases that can't be told apart from here: wrong owner, unknown id, and
already-cancelled. If the vault side needs to distinguish "already cancelled" from "not
yours" (e.g. to make a cancel idempotent), that needs a small addition on this app's side
first — flagged below.

### `GET /api/gatsby/hours?email=...`

The replacement for `totals()` summing the markdown ledger itself.

```bash
curl -s "https://sthsasb.com/api/gatsby/hours?email=atran12@students.esuhsd.org" \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET"
```

Response `200` (empty history is not an error):

```json
{
  "entries": [
    { "id": "hr_1001", "studentEmail": "atran12@students.esuhsd.org", "studentName": "Alex Tran",
      "hours": 6, "source": "admin_manual", "note": "Welcome Week setup",
      "createdBy": "phamm@esuhsd.org", "createdAt": "2026-08-15T20:00:00Z" }
  ],
  "total": 6
}
```

`source` is one of `"attendance" | "admin_manual" | "gatsby"` — `"gatsby"` exists in the
type today for exactly this bridge, for whenever this app grows a route that lets Gatsby
*write* an hours entry directly (it doesn't have one yet — see gaps below).

### `GET /api/gatsby/student?email=...`

A student's active signups (confirmed + waitlist) with the opportunity attached, so
"what am I signed up for" is one call instead of N.

```bash
curl -s "https://sthsasb.com/api/gatsby/student?email=atran12@students.esuhsd.org" \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET"
```

Response `200`: `{ "signups": [ { ...ResolvedSignup, "opportunity": {...} } ] }`.

## Verified against a local run

All five routes were exercised end-to-end against a local dev instance
(`GATSBY_SHARED_SECRET=testsecret`) before this doc was written — no/bad token → `401`;
good token → real seeded data; a live signup followed by reading it back through
`/student` and `/hours`. Raw transcript kept alongside this file's authoring session; the
shapes above are copied from those real responses, not hand-typed.

## Exactly which `hours.py` functions change

| Function | Change |
|---|---|
| `signup(..., action="sign_up")` | Instead of appending a row to the person's markdown ledger, resolve which `Opportunity` the request means (see "the day → opportunity gap" below), then `POST /api/gatsby/signup`. The reply text Gatsby sends back should switch from "down for {when}" to phrasing built from the response's `slot`/`position` (`"confirmed for Club Rush Setup"` / `"you're #2 on the waitlist for Club Rush Setup"`). |
| `signup(..., action="cancel")` | `POST /api/gatsby/cancel` with the `signupId` saved from the original signup response, instead of flipping `status` to `"cancelled"` in the ledger. `hours.py`'s existing guard ("can't cancel a shift with hours already logged") has no equivalent on this side yet — see gaps. |
| `totals()` | Replace the ledger read + sum with `GET /api/gatsby/hours?email=`. The rule-note logic (`hours_required()`, `is_exempt()`, the "X short of Y" phrasing) stays vault-side and wraps the number this endpoint returns — that part isn't duplicated data, it's a rule applied to a number, which is fine to keep local. |
| `correct(...)` | **No endpoint exists for this yet.** See gaps — don't repoint this one until there's an authenticated way to do it. |
| `week_report(...)` | Can stay vault-side, but should stop reading the markdown ledgers directly. It becomes a loop over the known roster's emails, calling `GET /api/gatsby/hours?email=` per person and filtering to the report window client-side (there's no bulk "hours for everyone in a date range" endpoint — see gaps). The advisor-only gate (`_is_asb_advisor`) stays exactly as-is; this app has no admin auth on this bridge to lean on instead. |
| `shift(...)` (check-in / check-out) | **Not covered by this bridge at all.** This is the biggest structural gap — see below. Leave it reading/writing the vault ledger for now; repointing it prematurely is how you get two sources of truth, not how you avoid it. |
| `next_task(...)` | Unrelated to hours or signups (task delegation memory) — no change, stays fully vault-side. |

## The day → opportunity gap

`hours.py`'s `signup()` takes a bare date ("put me down for Wednesday") and checks it
against `bankable_days()` — it has no concept of a named, capacity-limited *thing* to
sign up for. This app's `Opportunity` is exactly that (a title, a location, a capacity, a
specific shift). Before `POST /api/gatsby/signup` can be called, the vault side needs to
turn "Wednesday" into an `opportunityId` — most likely by calling
`GET /api/gatsby/opportunities` and matching on date/weekday, then disambiguating out
loud if more than one open opportunity falls on that day (which already happens in the
seed data — three separate "After-School Help — Mr. Pham" shifts on three different
Tue/Wed/Thu). That matching logic doesn't exist anywhere yet and is real work, not a
detail.

## What this bridge does not yet cover (flag before repointing further)

These are gaps in *this app's* Gatsby API, not things to patch around in Python:

1. **Check-in / check-out has no endpoint.** The entire premise of `shift()` — texting
   "here" and "done" to log real clock times — has no counterpart in this app's model.
   Hours here only exist once an admin confirms attendance on an existing signup
   (`setAttendance`); there's no self-reported "I worked N hours" path at all. Bridging
   `shift()` for real means either this app grows a self-check-in concept (a real data
   model change, out of this agent's scope — `src/lib/data/**` is import-only for this
   build), or `shift()` keeps living entirely in the vault and the two hour-earning
   mechanisms (admin-confirmed attendance vs. self-reported check-in) stay explicitly
   separate rather than pretending to be the same number. Don't merge them silently.
2. **No correction endpoint.** `correct()` edits a row and always calls
   `memory.log_correction` in the same breath — there's no way to do the equivalent
   against this app's data from Gatsby today. Once this app is the source of truth,
   disputing an hours entry needs to become an admin action taken in the web dashboard
   (`adjustHours` / `setAttendance`), or this bridge needs a new admin-authenticated
   route. Until one exists, keep `correct()` pointed at the vault, or have it reply
   "tell Pham, he can fix it on the dashboard" instead of writing anywhere.
3. **No bulk/date-ranged hours endpoint.** `week_report()` will need to loop
   `GET /api/gatsby/hours?email=` once per roster member. Fine for a ~dozen-person ASB
   roster; would need a real `GET /api/gatsby/hours-report?start=&end=` if the roster
   grows or this gets called often.
4. **Cancel can't distinguish "not yours" from "already cancelled" from "unknown id"**
   (see the cancel section above) — a minor gap, but means `hours.py`'s cancel reply
   text can't be as specific as it is today without a small addition here first
   (most likely a `getSignup(id)` method on `DataAPI`, which is outside this agent's
   file boundaries to add).
5. **Exemptions and requirement rules aren't ported.** `bankable_days()`,
   `hours_required()`, `max_shift_hours()`, and the exec/class-officer waiver
   (`EXEMPT_TAGS`) all live only in the vault's rule note. If sthsasb.com's own
   dashboard ever needs to say "you're X short of the requirement," that rule needs to
   live somewhere both sides can read — right now it's vault-only, which is fine as long
   as nothing on this app's side quietly reimplements a second copy of "25 hours" or
   "Tue/Wed/Thu."

## v2 endpoints (Phase G)

Three additions on top of the original five routes, plus a stamp on the existing signup
route. Same auth contract throughout: `Authorization: Bearer <GATSBY_SHARED_SECRET>`,
503 `{"error": "bridge not configured"}` when the secret is unset, 401
`{"error": "unauthorized"}` on a missing/wrong token.

### `source`/`via` stamping on bridge writes

`POST /api/gatsby/signup` now passes `via: "gatsby"` into `db.signUp(...)`. The resulting
`Signup` row carries `via: "gatsby"` (see `Signup` in `src/lib/types.ts`), which is what
`<GatsbyMark />` (`src/components/gatsby-mark.tsx`) keys off to render the AI-sparkle badge
on the admin roster and the student's own signup list — "booked with Gatsby" is now a real,
inspectable fact on the row, not just documentation. `PaperworkRequest.source` already has a
`"gatsby"` variant in the type for the same purpose once paperwork actions can be created
through the bridge (not yet — Phase B territory).

### `GET /api/gatsby/notifications`

The drain half of the notifications outbox. Every paperwork status transition (Phase P2,
minutes-driven approvals) writes an `AppNotification` row; this is how the bot turns that
into an outbound text ("your RPO for Cases of Tennis Balls was approved"). Returns
**undelivered** notifications only — once the bot has actually sent the message, it must
call the ack endpoint below or the same notification will be returned again next poll.

```bash
curl -s https://sthsasb.com/api/gatsby/notifications \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET"
```

Response `200`:

```json
{
  "notifications": [
    {
      "id": "ntf_1001",
      "recipientEmail": "atran12@students.esuhsd.org",
      "kind": "paperwork_status",
      "title": "RPO approved",
      "body": "Your RPO for \"Cases of tennis balls\" was approved at Meeting #5.",
      "paperworkId": "pw_2044",
      "createdAt": "2026-08-24T23:59:00Z"
    }
  ]
}
```

`kind` is one of `"paperwork_status" | "reminder" | "general"`. `paperworkId` is `null` for
notifications not tied to a paperwork record. No ordering guarantee is made beyond whatever
`db.listUndeliveredNotifications()` returns — poll on an interval and ack everything you
successfully deliver each pass.

### `POST /api/gatsby/notifications/ack`

```json
{ "ids": ["ntf_1001", "ntf_1002"] }
```

```bash
curl -s -X POST https://sthsasb.com/api/gatsby/notifications/ack \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"ids":["ntf_1001","ntf_1002"]}'
```

Response `200`: `{ "acked": 2 }` — the count of ids that were still undelivered at call
time (already-acked or unknown ids are silently no-ops and don't add to the count, so a
retried ack call is safe to send twice). Errors: `400` if `ids` is missing, not an array,
or empty.

**Call this only after the text has actually been sent.** Acking before delivery is how a
notification gets permanently lost — there's no "redeliver" path once
`deliveredToGatsbyAt` is set.

### `GET /api/gatsby/role?email=...`

Role + verification + club offices held, for Gatsby's "are you really the officer for that
club?" dialogue (Phase 0's role-verification model: self-reported roles are `unverified`
until an admin or advisor confirms them).

```bash
curl -s "https://sthsasb.com/api/gatsby/role?email=atran12@students.esuhsd.org" \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET"
```

Response `200` — profile found:

```json
{
  "email": "atran12@students.esuhsd.org",
  "name": "Alex Tran",
  "role": "club_officer",
  "roleDetail": "Cross Country",
  "roleVerified": false,
  "loginCount": 6,
  "clubs": [
    { "id": "club_9", "name": "Cross Country", "office": "officer" }
  ]
}
```

Response `200` — no profile on file yet (role never self-reported):

```json
{
  "email": "newkid@students.esuhsd.org",
  "role": null,
  "roleVerified": false,
  "clubs": []
}
```

`clubs` is computed fresh from `db.listClubs()` on every call (not cached on the profile):
an entry appears once per club where the email matches `presidentEmail` (`office:
"president"`) or appears in `officerEmails` (`office: "officer"`) — president wins if
somehow both are true for the same club. This is independent of `role`/`roleVerified`, on
purpose: a claimed role can be unverified while club membership (an admin-maintained list)
is a harder fact. The suggested bot dialogue: if the caller claims to be an officer for a
club that doesn't appear in `clubs`, or `roleVerified` is `false`, prompt to verify with an
advisor rather than trusting the claim outright.

Errors: `400` if `email` is missing or malformed (same `.includes("@")` check as the other
bridge routes).

## The one rule that matters more than any endpoint shape

Once `signup()`'s `sign_up`/`cancel` branches and `totals()` are repointed at this API,
**stop writing to `40 Operations/Hours/<Name> Hours.md` for anything this bridge now
answers.** A markdown row and a `Signup`/`HoursEntry` record disagreeing is not a
"which one's more recent" bug to shrug at later — it's the exact failure mode `hours.py`
was written to prevent for itself, now happening one layer up between two systems
instead of within one file. If the ledger stays useful as a historical archive, mark it
read-only and say so in the note; don't let two things both claim to be live.
