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
- Missing, malformed, extra-token, wrong-scheme, or wrong-token header -> **401**
  `{"error": "unauthorized"}`.
- All error responses use the same envelope: `{"error": "<message>"}`.

## Endpoints

Base URL is whatever this app is deployed at, e.g. `https://sthsasb.com` (or
`http://localhost:3204` in dev).

### `GET` / `POST /api/gatsby/manage`

Gatsby's authenticated ASB manager endpoint. `GET` returns the current event,
Kanban, message-channel, and paperwork state alongside the STHS operating context. `POST`
executes one explicit action and records it in the audit log. Supported actions
are `create_event`, `log_hours`, `adjust_hours`, `assign_task`, `move_task`,
`send_message`, `file_paperwork`, `move_paperwork`, and — new, see "Events that
happen on more than one date" below — `create_event_plan`, `copy_event`, and
`update_series`.

Every action also has its own narrow route (`POST /api/gatsby/manage/<action-in-kebab-case>`,
e.g. `/api/gatsby/manage/create-event-plan`) with the same body minus the
`action` field, for OpenAPI tool callers. Both surfaces share one module, so
they cannot drift.

`adjust_hours` is the correction path: an authenticated way to amend an hours
total. It wraps the same `DataAPI.adjustHours` as `log_hours` (same
`source: "gatsby"`, same audit trail), but `note` is **required** — a
correction always needs a stated reason, unlike a fresh grant. It records a
signed compensating entry (`hours` can be negative); it never edits or deletes
a past `HoursEntry`, so the audit log always shows what changed and why.

```bash
curl -s -X POST http://localhost:3204/api/gatsby/manage \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET" -H "Content-Type: application/json" \
  -d '{"action":"adjust_hours","studentEmail":"testcurl2@students.esuhsd.org","studentName":"Test Curl Two","hours":1.5,"note":"Correction: attendance was under-logged for Club Rush setup"}'
```

Response `200`:

```json
{
  "ok": true,
  "hours": {
    "id": "hr_00u9",
    "studentEmail": "testcurl2@students.esuhsd.org",
    "studentName": "Test Curl Two",
    "hours": 1.5,
    "note": "Correction: attendance was under-logged for Club Rush setup",
    "source": "gatsby",
    "createdBy": "gatsby@sthsasb.com",
    "createdAt": "2026-08-29T16:29:36.666Z"
  }
}
```

Omitting `note` (or sending an empty one) returns `400 {"error": "invalid
management action"}` — this is enforced by the request schema, not a runtime
check, so a malformed correction never reaches the data layer.

Every write uses the same data layer as the admin dashboard; it is not a
suggestion queue. The bearer secret remains required for every request. The
returned school context is limited to the records and rules represented by
this application; Gatsby must ask when a fact is not present rather than
invent it.

Paperwork rows hold workflow status only. Source files, signatures, phone
numbers, and other student-sensitive content are outside this application.

### Events that happen on more than one date

An **event** is the plan Mr. Pham has in his head ("Homecoming setup"). A
**shift** is one dated occurrence of it, and a shift is the only thing a
student ever signs up for. Those used to be the same record, which is why
"edit the event" and "edit Tuesday" were the same action.

The vocabulary, because the two ids are easy to swap:

| id | what it identifies | signup target? |
| --- | --- | --- |
| `opportunityId` (`Opportunity.id`) | one dated shift | **yes** — this is what `POST /api/gatsby/signup` wants |
| `eventId` | the parent plan that owns the shift | no |
| `seriesId` | the repeat rule that generated the shift; `null` on a one-off | no |

**Nothing about `opportunityId` changed.** `create_event` still does exactly
what it always did — one dated shift, one roster, one signup target — and its
request and response shapes are unchanged. The only difference is invisible
from the outside: that shift now also gets its own single-shift parent event.
Existing payloads keep working; existing ids keep working.

#### `create_event_plan`

One atomic call that creates the event, its optional repeat rule, and every
occurrence. Use it whenever the answer to "how many dates?" is more than one —
`create_event` sixteen times in a row is the thing this replaces.

```bash
curl -s -X POST http://localhost:3204/api/gatsby/manage \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET" -H "Content-Type: application/json" \
  -d '{
    "action": "create_event_plan",
    "name": "After-School Help — Mr. Pham",
    "welcomeMessage": "Room 803, every Tuesday and Thursday. Bring a pen.",
    "category": "Workroom",
    "status": "open",
    "series": {
      "template": { "title": "After-School Help", "startTime": "15:00", "capacity": 8, "hoursValue": 2, "bonusHours": 0 },
      "schedule": { "kind": "weekly", "interval": 1, "weekdays": [2, 4], "startsOn": "2026-09-08", "endsOn": "2026-12-17" }
    }
  }'
```

Fields:

- `name` (required) — the event as a human names it.
- `welcomeMessage`, `category`, `defaultLocation`, `color` — event-level
  presentation. `defaultLocation` defaults to `Room 803`.
- `series` — `{ template, schedule }`, or omitted/`null` for a one-off. The
  template's `description`, `location`, `durationMinutes` (120), `hoursValue`
  (2), and `bonusHours` (0) all have school defaults, so `title`, `startTime`,
  and `capacity` are the minimum.
- `shifts` — explicit `{ startsAt, endsAt, template }` dates, created **in
  addition to** the series occurrences. Use for the one Saturday that doesn't
  fit the pattern.
- `status` (default `draft`), `publishAt`, `imageUrl`.

At least one of `series` or `shifts` must be present, or the call is a `400`.

The `schedule` is validated by the same schema the site's own planner preview
uses, so what the API accepts and what the planner draws can never disagree.
Five shapes:

| `kind` | fields | means |
| --- | --- | --- |
| `dates` | `dates: ["2026-09-08", ...]` | exactly these days |
| `daily` | `interval`, `startsOn`, `endsOn` | every N days |
| `weekly` | `interval`, `weekdays: [0..6]`, `startsOn`, `endsOn` | every N weeks on those weekdays (0 = Sunday) |
| `monthly` + `mode: "day_of_month"` | `interval`, `dayOfMonth`, `startsOn`, `endsOn` | "the 14th of every month" |
| `monthly` + `mode: "weekday_of_month"` | `interval`, `ordinal` (1–4 or -1 for last), `weekday`, `startsOn`, `endsOn` | "the second Tuesday" |

Two rules the schema enforces rather than trusts: **the end date is required**,
and the whole run must fit inside one school year (365 days). A months-without-
that-day case is *skipped*, never rolled forward — someone who says "the 31st"
means the 31st, and quietly putting the shift on March 3rd because February is
short is a wrong answer that looks like a right one.

Response `200` is `{ "ok": true, "plan": { "event": {...}, "series": [...], "shifts": [...] } }`,
where each entry in `shifts` is a full opportunity record (including
`confirmedCount` / `waitlistCount` / `spotsLeft`) whose `id` is the signup
target for that date.

#### `copy_event`

Duplicates an event onto a new first date. Structure and *relative* timing
survive — every shift moves by the same whole-day delta, so a three-day event
stays three days long — and nothing else does: **no signups, no attendance, no
earned hours, ever.** The copy lands as a `draft` unless `status` says
otherwise, so nobody publishes a duplicate by accident.

```bash
curl -s -X POST http://localhost:3204/api/gatsby/manage \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET" -H "Content-Type: application/json" \
  -d '{"action":"copy_event","eventId":"ev_1002","firstDate":"2027-09-14","name":"Homecoming setup 2027"}'
```

`eventId` is the **parent event's** id, not an `opportunityId`. Response is the
same `{ "ok": true, "plan": {...} }` shape as `create_event_plan`.

#### `update_series`

Edits a repeating event *through one of its occurrences*, at the scope the
organizer chose. The scope is the whole point, and the wrong default is the
failure people remember ("I moved one Tuesday and it moved all of them"), so
**confirm the scope out loud before calling**:

| `scope` | touches | side effect |
| --- | --- | --- |
| `occurrence` | only that one date | that date is detached from the series (`seriesId` cleared), so a later `series` edit can't undo the deliberate exception |
| `future` | that date and every later one | the series splits; earlier dates keep the old template |
| `series` | every date, past ones included | — |

```bash
curl -s -X POST http://localhost:3204/api/gatsby/manage \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET" -H "Content-Type: application/json" \
  -d '{"action":"update_series","seriesId":"se_1001","opportunityId":"op_1042","scope":"future",
       "template":{"location":"Library","capacity":12}}'
```

`template` is a partial patch — only the fields you send change. `schedule`
replaces the repeat rule and is only accepted at `future` or `series` scope
(`occurrence` scope has no repeat rule left to change, and returns a `400`
saying so). Send at least one of the two.

Occurrences that already have signups are never dropped silently: they are
cancelled and reported, and the returned plan reflects what actually happened
rather than what was asked for.

### `GET /api/gatsby/events`

The parent-event view of the same data `/api/gatsby/opportunities` serves —
every event with its repeat rules and its dated shifts. This is where an
`eventId` for `copy_event`, or a `seriesId` for `update_series`, comes from.

```bash
curl -s https://sthsasb.com/api/gatsby/events \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET"
```

Response `200`:

```json
{
  "events": [
    {
      "event": {
        "id": "ev_1004",
        "name": "After-School Help — Mr. Pham",
        "welcomeMessage": "Room 803, every Tuesday and Thursday.",
        "category": "Workroom",
        "defaultLocation": "Room 803",
        "color": "#2c3e50",
        "createdBy": "gatsby@sthsasb.com",
        "createdAt": "2026-09-01T17:02:11.004Z"
      },
      "series": [
        {
          "id": "se_1001",
          "eventId": "ev_1004",
          "template": { "title": "After-School Help", "description": "", "location": "Room 803", "startTime": "15:00", "durationMinutes": 120, "capacity": 8, "hoursValue": 2, "bonusHours": 0 },
          "schedule": { "kind": "weekly", "interval": 1, "weekdays": [2, 4], "startsOn": "2026-09-08", "endsOn": "2026-12-17" }
        }
      ],
      "shifts": [ { "id": "op_1042", "eventId": "ev_1004", "seriesId": "se_1001", "…": "full opportunity record" } ]
    }
  ]
}
```

Add `?includeHidden=true` to also get draft/scheduled/archived shifts, for
planning questions. The default is the students-eye view.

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
      "spotsLeft": 12,
      "eventId": "ev_1003",
      "seriesId": null,
      "bonusHours": 0,
      "event": {
        "id": "ev_1003",
        "name": "Club Rush Setup",
        "welcomeMessage": "",
        "category": "Events",
        "defaultLocation": "Quad",
        "color": "#e8590c",
        "createdBy": "gatsby@sthsasb.com",
        "createdAt": "2026-08-20T15:00:00.000Z"
      }
    }
  ]
}
```

Only `status: "open"` opportunities are returned — draft/scheduled/closed/archived ones
are hidden, same as the public signup page.

Four fields are new here, and all four are **additive** — every field that was
in this response before still has the same name and the same meaning, and `id`
is still the dated occurrence and still what `POST /api/gatsby/signup` wants:

- `eventId` — the parent event that owns this shift. Every shift has one.
- `seriesId` — the repeat rule that generated it, or `null` for a one-off.
- `bonusHours` — an *additive* incentive on top of `hoursValue`, never a
  replacement for it. Attendance awards `hoursValue + bonusHours`. `0` on
  everything that predates the field, so old arithmetic still comes out right.
- `event` — the parent event inlined, so "this is the Wednesday shift of
  Homecoming setup" needs no second round trip. Best-effort: if the lookup
  fails the list still comes back, just without it.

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

Errors: `400` missing/invalid fields, `404` opportunity not found or deleted between
the read and the write, `409` opportunity isn't `status: "open"` **or has already
ended**. Those last two are refusals, not failures: a `500` from this endpoint always
means something is genuinely broken, so a bot may retry a `5xx` and must not retry a
`4xx`. ("Already ended" used to come back as a `500` — see `src/lib/data/errors.ts`.) This is the same `db.signUp()` every web signup goes through — a
Gatsby-sourced signup is byte-for-byte the same `Signup` row a web one would produce
(the source isn't tagged anywhere, by design: "signed up" doesn't need to remember
which door someone walked through).

### `POST /api/gatsby/cancel`

```json
{ "signupId": "su_10ab", "studentEmail": "atran12@students.esuhsd.org" }
```

Cancels as the student (`actor = studentEmail`, `asAdmin: false`) — mirrors
`hours.py`'s own rule that a check-out can only be closed by whoever opened the
check-in. Backed by `DataAPI.getSignup(id)`, which fetches a signup regardless of
state (unlike `listSignupsForStudent`, which only returns a student's *active*
signups), so the three cases below are told apart instead of all collapsing into
one 403:

- Unknown `signupId` -> **404** `{"error": "signup not found"}`.
- Signup belongs to a different student -> **403**
  `{"error": "this signup doesn't belong to that student"}`.
- Signup already cancelled or removed by an admin -> **200**
  `{"ok": true, "alreadyCancelled": true}`. Deliberately a success, not an error —
  the bot retries on flaky mobile networks, and a retried cancel should be a
  no-op, not a failure indistinguishable from "wrong owner".
- Otherwise -> cancels and returns **200** `{"ok": true}`.

Captured from a live local run (`op_00rv`/`op_00rw` from the mock seed data):

```bash
curl -s -X POST http://localhost:3204/api/gatsby/cancel \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET" -H "Content-Type: application/json" \
  -d '{"signupId":"su_00u4","studentEmail":"testcurl1@students.esuhsd.org"}'
# -> 200 {"ok":true}

# same call again (bot retried after a dropped response):
curl -s -X POST http://localhost:3204/api/gatsby/cancel ... -d '{"signupId":"su_00u4", ...}'
# -> 200 {"ok":true,"alreadyCancelled":true}

curl -s -X POST http://localhost:3204/api/gatsby/cancel ... -d '{"signupId":"su_doesnotexist", ...}'
# -> 404 {"error":"signup not found"}

# su_00u7 belongs to testcurl2, cancelled here as testcurl1:
curl -s -X POST http://localhost:3204/api/gatsby/cancel ... -d '{"signupId":"su_00u7","studentEmail":"testcurl1@students.esuhsd.org"}'
# -> 403 {"error":"this signup doesn't belong to that student"}
```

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
      "createdBy": "phamma@esuhsd.org", "createdAt": "2026-08-15T20:00:00Z" }
  ],
  "total": 6
}
```

`source` is one of `"attendance" | "admin_manual" | "gatsby"`. Gatsby records a
confirmed or advisor-authorized adjustment through the authenticated
`log_hours` management action, which creates the same `HoursEntry` used by the
admin dashboard and marks its source as `"gatsby"`.

### `GET /api/gatsby/hours-report?start=&end=`

Bulk, date-ranged hours across every student with entries in the window — the
replacement for looping `GET /hours?email=` once per roster member (what
`week_report()` would otherwise have to do). `start`/`end` are ISO dates
(`2026-08-01`) or full ISO timestamps; a bare date is widened to cover the whole
day in UTC, so `end=2026-08-07` includes an entry logged at
`2026-08-07T23:59:59Z`.

```bash
curl -s "http://localhost:3204/api/gatsby/hours-report?start=2026-08-29&end=2026-08-29" \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET"
```

Response `200` (captured from the local run above — `testcurl2` had one
`"gatsby"`-sourced entry logged that day):

```json
{
  "students": [
    {
      "email": "testcurl2@students.esuhsd.org",
      "name": "Test Curl Two",
      "entries": [
        {
          "id": "hr_00u9",
          "studentEmail": "testcurl2@students.esuhsd.org",
          "studentName": "Test Curl Two",
          "hours": 1.5,
          "note": "Correction: attendance was under-logged for Club Rush setup",
          "source": "gatsby",
          "createdBy": "gatsby@sthsasb.com",
          "createdAt": "2026-08-29T16:29:36.666Z"
        }
      ],
      "total": 1.5
    }
  ],
  "windowTotal": 1.5
}
```

Errors: `400` if `start`/`end` are missing, not parseable as dates, or `start`
is after `end`.

### `GET /api/gatsby/student?email=...`

A student's active signups (confirmed + waitlist) with the opportunity attached, so
"what am I signed up for" is one call instead of N.

```bash
curl -s "https://sthsasb.com/api/gatsby/student?email=atran12@students.esuhsd.org" \
  -H "Authorization: Bearer $GATSBY_SHARED_SECRET"
```

Response `200`: `{ "signups": [ { ...ResolvedSignup, "opportunity": {...} } ] }`.

## Verified against a local run

All routes were exercised end-to-end against a local dev instance
(`GATSBY_SHARED_SECRET=testsecret`) before this doc was written — no/bad token → `401`;
good token → real seeded data; a live signup followed by reading it back through
`/student` and `/hours`. The gap-closing work (getSignup-backed cancel semantics,
`hours-report`, `adjust_hours`) was verified in the same way: signup → cancel →
cancel again (`200` then `200 alreadyCancelled:true`), cancel a made-up id (`404`),
cancel someone else's signup (`403`), `hours-report` for a window that does and
doesn't include a known entry, and an `adjust_hours` correction confirmed showing up
in both `GET /api/gatsby/hours?email=` and the admin dashboard's Audit tab. Raw
transcript kept alongside this file's authoring session; the shapes above are
copied from those real responses, not hand-typed.

## Exactly which `hours.py` functions change

| Function | Change |
|---|---|
| `signup(..., action="sign_up")` | Instead of appending a row to the person's markdown ledger, resolve which `Opportunity` the request means (see "the day → opportunity gap" below), then `POST /api/gatsby/signup`. The reply text Gatsby sends back should switch from "down for {when}" to phrasing built from the response's `slot`/`position` (`"confirmed for Club Rush Setup"` / `"you're #2 on the waitlist for Club Rush Setup"`). |
| `signup(..., action="cancel")` | `POST /api/gatsby/cancel` with the `signupId` saved from the original signup response, instead of flipping `status` to `"cancelled"` in the ledger. `hours.py`'s existing guard ("can't cancel a shift with hours already logged") has no equivalent on this side yet — see gaps. |
| `totals()` | Replace the ledger read + sum with `GET /api/gatsby/hours?email=`. The rule-note logic (`hours_required()`, `is_exempt()`, the "X short of Y" phrasing) stays vault-side and wraps the number this endpoint returns — that part isn't duplicated data, it's a rule applied to a number, which is fine to keep local. |
| `correct(...)` | `POST /api/gatsby/manage {"action":"adjust_hours",...}` (required `note`), instead of editing a row and calling `memory.log_correction` — see the correction path above. Always calls `log_correction` (or the vault-side equivalent) in the same breath still applies; it just also now hits this app so the number changes for real instead of only in the ledger. |
| `week_report(...)` | `GET /api/gatsby/hours-report?start=&end=` in one call, instead of looping `GET /api/gatsby/hours?email=` per roster member. The advisor-only gate (`_is_asb_advisor`) stays exactly as-is; this app has no admin auth on this bridge to lean on instead. |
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

Closed since the table above was first written: `getSignup(id)` now exists on
`DataAPI`, cancel tells apart unknown-id/wrong-owner/already-cancelled (see
`POST /api/gatsby/cancel` above), `GET /api/gatsby/hours-report?start=&end=`
answers the bulk/date-ranged case, and `adjust_hours` on
`POST /api/gatsby/manage` is the correction path. Remaining gaps in *this
app's* Gatsby API, not things to patch around in Python:

1. **Check-in / check-out has no endpoint.** The entire premise of `shift()` — texting
   "here" and "done" to log real clock times — has no counterpart in this app's model.
   Hours here only exist once an admin confirms attendance on an existing signup
   (`setAttendance`); there's no self-reported "I worked N hours" path at all. Bridging
   `shift()` for real means either this app grows a self-check-in concept (a real data
   model change, out of this agent's scope — `src/lib/data/**` is import-only for this
   build), or `shift()` keeps living entirely in the vault and the two hour-earning
   mechanisms (admin-confirmed attendance vs. self-reported check-in) stay explicitly
   separate rather than pretending to be the same number. Don't merge them silently.
2. **Exemptions and requirement rules aren't ported.** `bankable_days()`,
   `hours_required()`, `max_shift_hours()`, and the exec/class-officer waiver
   (`EXEMPT_TAGS`) all live only in the vault's rule note. If sthsasb.com's own
   dashboard ever needs to say "you're X short of the requirement," that rule needs to
   live somewhere both sides can read — right now it's vault-only, which is fine as long
   as nothing on this app's side quietly reimplements a second copy of "25 hours" or
   "Tue/Wed/Thu."

## The one rule that matters more than any endpoint shape

Once `signup()`'s `sign_up`/`cancel` branches and `totals()` are repointed at this API,
**stop writing to `40 Operations/Hours/<Name> Hours.md` for anything this bridge now
answers.** A markdown row and a `Signup`/`HoursEntry` record disagreeing is not a
"which one's more recent" bug to shrug at later — it's the exact failure mode `hours.py`
was written to prevent for itself, now happening one layer up between two systems
instead of within one file. If the ledger stays useful as a historical archive, mark it
read-only and say so in the note; don't let two things both claim to be live.

---

## The in-app Gatsby chat (separate from this bridge)

Added 2026-08-30. `/admin/gatsby` used to embed the Open WebUI container from
`ops/gatsby-chat/` in an iframe, pointed at by `GATSBY_CHAT_URL`. It no longer does.
The chat is now native React (`src/components/admin/gatsby-chat.tsx`) talking to
`POST /api/gatsby/chat`, which streams from OpenRouter.

**Honest note:** Open WebUI is a SvelteKit app. Its components cannot be dropped into
this React codebase, so nothing was forked from it — the new surface matches its layout
and interaction pattern (centered column, right-aligned user turns, streaming assistant
prose, autogrowing composer) and shares no code with it.

### What that changed

| | Before | Now |
|---|---|---|
| Chat UI | `<iframe src={GATSBY_CHAT_URL}>` | native, `gatsby-chat.tsx` |
| Model | whatever the container was configured with | resolved by `src/lib/gatsby/model.ts` |
| Persona | Open WebUI's own system prompt | `glm.md` at the repo root |
| Auth | none (the container was open on localhost) | the app's session cookie, `isStaff` only |

### Configuration

- `OPENROUTER_API_KEY` — required. Unset, `/api/gatsby/chat` returns **503** with an
  explanatory message and the page says so up front rather than failing on first send.
  Same posture as the bridge above: it never falls open.
- `OPENROUTER_MODEL` — optional pin. Unset, `src/lib/gatsby/model.ts` resolves the newest
  `z-ai/glm-*-flash` from OpenRouter's keyless `/api/v1/models` list once per process,
  falling back to `z-ai/glm-5.3-flash` (verified live 2026-08-30, $0.075/M in,
  $0.25/M out) if that fetch fails.

### Request limits and failure behavior

- A request may contain at most 40 messages, 8,000 characters per message,
  48,000 message characters total, and 128 KiB in the complete JSON body. Invalid
  conversations return **400**; an oversized body returns **413**.
- Each validated request asks OpenRouter for at most 1,200 output tokens and times
  out after 60 seconds. Provider connection, timeout, and refusal failures return
  **502** rather than a partial success response.
- Each signed-in staff account may make 20 validated requests per minute. This is a
  per-process safeguard, so counters reset on deploys and are not shared across
  server instances.
- Closing or stopping the browser response cancels the provider stream. The response
  is never cached, and malformed provider frames are skipped without discarding the
  valid text around them.

### `ops/gatsby-chat/` is now optional

The container is still on disk and still works standalone — Josh's OpenRouter key lives
in its `.env`, which is why it wasn't removed. The app simply no longer points at it, and
`GATSBY_CHAT_URL` is unused. Nothing breaks if the container is never started again.

### What is deliberately NOT wired up

The sixteen management actions under `/api/gatsby/manage/*` and their OpenAPI spec are
untouched, and the in-app chat cannot call them. Gatsby drafts and advises; a human
commits. Tool-calling through this chat, with an approval step, is a follow-up.
