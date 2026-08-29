# Handoff — sthsasb.com UI/feature batch

Context window hit the 300K guard mid-task. This session's ask was six
separate feature builds in one message; only the foundational data-model
layer for one of them is done. Everything below is verified compiling and
tested live (mock backend) as of this commit's working tree — **nothing is
committed**, it's all uncommitted changes in the working tree. Start the next
session by reviewing `git status` / `git diff`, then either commit what's
here or keep going, per the plan below.

## Done and verified this session

**Nav/sidebar polish (earlier in this same session, fully done):**
- Top nav: removed "Clubs"/"STHS Drive", Gatsby logo replaces wordmark text.
- Admin sidebar: collapse button removed (now fixed-width, non-collapsible),
  profile footer redesigned with avatar circle (was missing in expanded
  state), "Students" renders as an indented sub-item under "Hours".
- Opportunities table: status dot column now properly centered.
- Color swatch picker (both the New Opportunity modal and the inline table
  picker): selection ring switched from `ring-foreground` (invisible on dark
  swatches) to `ring-primary` + a checkmark glyph.
- Triage deck: exit animation slowed 180ms → 360ms, added a colored glow
  flash on decide (green=Present/yes, red=No-show/no) — **this round's color
  values need revisiting**, see below.

**Registration data model (this round, foundational layer only):**
- `src/lib/types.ts`: added `OfficerRole`, `OfficerScope`, `StudentProfile`,
  `TriageDecision` (`"yes"|"no"|"remind_later"`), extended `StudentSummary`
  with `studentId`/`asbPeriod`/`officerScope`/`officerRole`.
- `src/lib/data/index.ts` (`DataAPI`): added `getStudentProfile`/
  `setStudentProfile`, widened `resolveTriageCard`'s decision type.
- `src/lib/data/mock.ts`: `Store.grades` renamed to `studentProfiles: Map<string,
  StudentProfile>`; `listStudents()` now also surfaces profile-only students
  (registered, no hours yet); added `triageSnoozedUntil` map + generic
  `remind_later` handling in `resolveTriageCard` (snoozes any card kind 24h
  without touching the underlying record) + filtering in `listTriageCards`.
- `src/lib/data/supabase.ts`: mirrored all of the above against the
  `students` table's new columns.
- `supabase/migrations/0009_student_profiles_and_snoozes.sql`: adds
  `student_id`, `asb_period`, `officer_scope`, `officer_role` to
  `public.students` (with a check constraint tying scope/role together), and
  a new `public.triage_snoozes` table.

Verified: `tsc --noEmit` clean, `eslint` clean on every touched file, full
dev-server restart + browser sign-in as Mr. Pham + `/admin/students` +
`/admin/triage` all load with zero console errors.

**One important gotcha hit and resolved:** `mock.ts`'s in-memory store
survives Turbopack HMR via `globalThis`, so editing `Store`'s shape while the
dev server is running leaves the *old* store object in memory (missing the
new field) until a full restart (`rm -rf .next` + relaunch). If you see
"Cannot read properties of undefined" pointing at an unrelated file/line,
that's almost certainly this — restart clean before debugging further.

## Done and verified — item 1 (this session, continuing from the handoff)

**Registration wizard UI — complete.**
- `src/app/(site)/login/actions.ts`: `registerSchema` now carries
  `studentId`/`gradeLevel`/`asbPeriod`/`officerScope`/`officerRole`. When
  `deriveRole(email) === "student"`, all five are validated (grade in
  `GRADE_LEVELS`, role checked against `CLASS_OFFICER_ROLES`/
  `EXEC_BOARD_ROLES` per scope) and `db.setStudentProfile(...)` is called
  right after `createAccount` succeeds. Staff/admin registration is
  untouched — the fields are simply absent from that form.
- `src/app/(site)/login/register-wizard.tsx` (new file): stateful step
  machine (`basics` → `ask_officer` → `officer_type` → `role_picker`),
  submits by building a `FormData` by hand and calling the `useActionState`
  action inside `startTransition` (no native `<form>` needed since fields
  live in component state across steps). "No" at the officer question
  submits immediately with `officerScope: "none"` — a regular student never
  sees a role picker. Back buttons at every branch.
- `src/app/(site)/login/login-card.tsx`: split into `StaffRegisterForm` (old
  simple form, now reachable via a "Staff?" link that swaps it in) and the
  wizard as the default. `useErrorToast` exported so both files share it.
- Fixed one real bug caught during browser verification: the grade/role
  `Select` components warned "changing uncontrolled to controlled" (value
  started as `undefined`) and displayed the raw enum value ("president")
  instead of the label ("President") — both fixed by always passing a
  defined `value` and an explicit label lookup as `SelectValue`'s children,
  matching the pattern already used in `grade-picker.tsx`/`opportunities-grid.tsx`.

**Verified live** (browser walkthrough via the `/browse` skill, mock
backend, dev server restarted clean first): filled the full wizard as a
class-officer student (name/grade/studentID/email/password/ASB period →
Yes → Class officer → President), submitted, landed signed-in on the
student home page with zero console errors. Confirmed via the admin Audit
log (`/admin/audit`) that every field persisted correctly: *"Test Student:
grade 11, ID 999999, Period 4 · class president"*, plus the account-created
entry. `tsc --noEmit` and `eslint` clean on every touched file.

Note: this left one test account ("Test Student",
teststudent@students.esuhsd.org) in the mock backend's in-memory store on
whichever dev server process is currently running — harmless (mock only,
resets on restart), but flagging so it isn't mistaken for real roster data.

## Not started — the rest of the original ask

Work through these **in this order** (later ones build on earlier ones):

### 2. Triage interaction changes (Josh's explicit answers, use these — don't re-litigate)
- Muted glow colors: current `FLASH_GLOW` in `triage-deck.tsx` is too
  saturated (`rgba(34,197,94,0.55)` etc.) — Josh said "very subtle tint."
  Drop alpha to ~0.10–0.15, smaller blur spread.
- Rename: card-level "I don't know" doesn't currently exist as a label (it
  was in *my* proposal, not the codebase) — nothing to rename there. What
  Josh is actually asking for is the **new up/down gesture labels**:
  - **Down = "Remind me later"** → calls `resolveTriageCardAction` with
    `decision: "remind_later"` (already wired server-side, see above) →
    queues/snoozes, resurfaces next day. Already fully implemented
    server-side; only the client gesture + button need adding.
  - **Up = "Skip"** (Josh: "you can decide" — this is the call I made,
    documented so it isn't re-litigated) → **100% client-side**, no server
    call: just move the card to the back of the local `cards` array so a
    hard one can be revisited after clearing easier ones. Needs zero backend
    work — don't add a server decision value for it.
- `triage-deck.tsx` currently only supports left/right drag (`drag="x"`).
  Needs `drag="xy"` or two separate gesture handlers, a vertical commit
  threshold, and up/down glow colors (amber for skip, blue for remind-later)
  in the same muted palette.

### 3. Triage deck-selection grid (Josh: "it's pretty simple")
New default view for `/admin/triage` — a grid of deck tiles instead of
jumping straight into one deck. Per Josh's spec:
- Each tile: title + short description + pending count.
- Click → flip animation → reveals that kind's swipeable stack (reuse
  `TriageDeck`, filtered by `TriageCard.kind`).
- Tiles refresh (recompute pending count) on demand, not full page reload.
- A tile whose deck just emptied animates out of the grid (disappearing
  animation, not just vanishing).
- Map the 4 tiles to the **real** `TriageKind`s we actually have —
  `attendance`, `staffing`, `club_review`, `hours_request` — labeled
  sensibly ("Attendance", "Staffing", "Club reviews", "Hours requests").
  Josh's example names ("Hours verification, Delegated tasks, Reminders,
  Opportunities") don't map 1:1 onto the data model (there's no
  "Reminders" kind — that's the remind-later *mechanism*, not a card
  category) — flag this substitution to him rather than silently forcing a
  category that doesn't exist.

### 4. Gatsby AI action parity
Josh's clarification: **not** literal unrestricted DB access — "anything Mr.
Pham could be doing through Gatsby AI, Gatsby AI should be able to do as
well." Extend `src/app/api/gatsby/manage/route.ts`'s `actionSchema`
discriminated union to cover every mutation the admin UI already exposes
that the bridge doesn't yet: opportunity update/delete, signup
remove/attendance, student profile edits, club review decisions, calendar,
announcements. Keep the existing pattern exactly (zod-validated per-action
schema, `actor = "gatsby@sthsasb.com"`, every write still goes through the
same audited `db.*` methods admin actions use — **do not** add a raw/generic
"execute arbitrary write" action; that's the thing Josh's own bridge design
was built to prevent).

### 5. Settings page
Model loosely on Claude desktop's settings. Josh listed 7 sections — build
what has **real backing**, and be upfront (in the UI or to Josh) about what
doesn't rather than faking data:
- **Dark mode** — genuinely buildable, no theme system exists yet. Need a
  theme provider + toggle + persisted preference (cookie or localStorage).
- **Password reset** — already exists as `password-reset-card.tsx`
  (currently lives on `/admin/hours` per an old comment) — relocate/link it
  here.
- **Integrations** — Drive link already exists (sidebar profile popover);
  surface it here too, this is real.
- **Hotkeys** — the sidebar's old `⌘\` collapse shortcut was removed this
  session (sidebar is fixed now). Could add a couple of genuinely wired
  hotkeys (e.g. `g` `d` → dashboard) and document them here.
- **AI reply conciseness** — no AI chat surface exists anywhere in this app
  to apply this setting to. Flag to Josh before building a control with
  nothing behind it.
- **Dashboard structure customization** — no drag/drop or layout-config
  system exists. Same flag.
- **AI spend (GLM 5.3 Flash vs Cerebras tokens)** — there is zero LLM
  billing/usage plumbing anywhere in this codebase; neither provider is
  integrated. **Do not fabricate numbers here** — this needs a real data
  source (where is Gatsby's actual LLM call happening — is it even in this
  repo, or is "Gatsby" an external service calling the `/api/gatsby/manage`
  bridge?). Ask Josh where the token-usage data would even come from before
  building a chart.

### 6. Real roster data — BLOCKED, needs Josh
He explicitly said: don't populate with more realistic-looking fake data,
populate with the actual people. Existing mock seed
(`src/lib/data/mock.ts` `seed()`) has a comment: *"Demo students (fake names
on purpose — never seed real students)"* — respect that; don't touch the
existing fake seed. Once Josh provides a real roster (CSV, sheet, pasted
list) with name/grade/studentId/email/asbPeriod/officer info, load it via
`setStudentProfile` + `createAccount`, not by hand-editing the seed file.

## Files touched this session (all uncommitted)
```
src/app/(site)/login/actions.ts
src/app/(site)/login/login-card.tsx
src/app/(site)/login/register-wizard.tsx  (new file)
src/components/admin/new-opportunity-dialog.tsx
src/components/admin/opportunities-grid.tsx
src/components/admin/triage-deck.tsx
src/components/shell/app-shell.tsx
src/components/shell/nav-bar.tsx
src/components/shell/sidebar.tsx
src/lib/data/index.ts
src/lib/data/mock.ts
src/lib/data/supabase.ts
src/lib/nav.ts
src/lib/types.ts
supabase/migrations/0009_student_profiles_and_snoozes.sql  (new file)
```
