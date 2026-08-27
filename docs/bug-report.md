# Bugs found, 2026-08-26

Found while rebuilding the dashboard. Everything under "Fixed" was reproduced
first, then fixed, then re-checked in the running app.

## Fixed

### 1. The session cookie died when the browser closed — the headline bug
`/api/auth/mock` set the cookie with `{ httpOnly, sameSite, path }` and **no
`maxAge`**, which makes it a *session* cookie by definition: the browser throws
it away when the process ends. Every student who shut a Chromebook lid came back
signed out and was walked through "make an account" again. Staff too.

**Fixed three ways, because one wasn't enough:**
- `SESSION_MAX_AGE` = 400 days on the cookie (Chrome silently clamps anything
  longer), plus `secure` in production.
- `src/proxy.ts` re-issues the cookie with a fresh Max-Age on every navigation,
  so an active user's clock never starts running down. Staff in particular are
  never expected to sign in twice.
- The sign-in route creates the roster record on first sign-in, so an account
  that was just made is immediately visible to staff.

**Verified:** `Set-Cookie: …; Expires=Fri, 01 Oct 2027; Max-Age=34560000;
HttpOnly; SameSite=lax`, and the same header re-issued on a later `/me` request.

**Note for whoever wires real auth:** this is the mock backend. Supabase Google
OAuth manages its own cookies via `@supabase/ssr` and has its own (shorter)
refresh-token lifetime — the fix above does not carry over automatically. That's
a separate configuration on the Supabase project.

### 2. Staff sign-in added Mr. Pham to the *student* roster
The sign-in route called `ops.ensureStudent()` for every account, so
`phamma@esuhsd.org` got a student record and was counted in "students with zero
hours". Now gated on `isStudentEmail()`.

### 3. The capacity badge overflowed its own box
`spotsLabel()` returned `"Full — waitlist open (2 waiting)"` — 30 characters —
into a `Badge` with `h-5`, `whitespace-nowrap` and `overflow-hidden`, sharing a
flex row with a second label. It clipped, and the clipped part was the waitlist
number a student actually needed. Split into a short pill (`"Waitlist"`,
`"3 left"`, never more than ~9 characters) plus a detail line underneath. The
badge can no longer outgrow its container by construction.

### 4. The hours distribution chart silently lost a student
Buckets were `1–4`, `5–9`, `10–24`, `25+` matched against raw hours. A student
on 9.5h matched none of them and vanished — the bars summed to 40 against a
roster of 41. Now bucketed on the rounded-up value, which is the number shown
everywhere else anyway.

### 5. "Open now" appeared as a bare lowercase status elsewhere
The grid rendered `{status}` under a `capitalize` class in one place and raw
enum values in toasts in another, so the same state read as "Open" and "open".
All status text now comes from `STATUS_LABEL` / `STATUS_CHOICE_LABEL`.

### 6. The selected colour swatch's ring bled into the fill
`ring-2 ring-foreground` sat directly on the coloured circle with a
`ring-offset`, and on the default swatch the dark ring visibly overlapped the
colour. The ring is now on an outer wrapper with a background-coloured gap and
the fill inset inside it — the overlap is structurally impossible rather than a
matter of tuning an offset.

### 7. `middleware.ts` is deprecated in Next.js 16
The rolling-session refresh was written as `middleware.ts`. Next 16 renamed the
convention to `proxy.ts` with a `proxy` export. Renamed; confirmed running in
the dev log (`proxy.ts: 1.4ms` on every request).

### 8. Two server-action modules exported non-action functions
`requireStaff` and `expandOccurrences` were exported from `"use server"` files.
Next only permits async exports there, and an exported async function becomes a
publicly callable server action. Both moved to plain modules
(`lib/auth`, `lib/recurrence`).

### 9. Admin actions were gated on `isAdmin`, admin *pages* on staff
Opening `/admin` to staff without changing the actions would have given advisors
screens where every button failed. All `/admin` mutations now gate on
`requireStaff()`.

### 10. A dashboard link used the wrong query parameter
`/admin/signups?opportunity=…` where the page reads `opportunityId`. It silently
fell back to the first event in the list.

### 11. Seeded audit rows all read "0 seconds ago"
`log()` stamped everything with the boot time, and `unshift` in chronological
seed order left the list oldest-first. `log()` now takes an optional timestamp
and the seed sorts once at the end.

### 12. `/me` was reachable by staff
Removing "My Hours" from their nav wasn't enough — the URL still worked and
showed an adult a semester progress bar toward a graduation requirement. Staff
are now redirected to the staff-hours tab.

## Known and deliberately not fixed

- **The mock backend is in-memory.** Every restart reseeds. That's the intended
  v1 behaviour until the Supabase project exists (`docs/data-backend.md`), but
  it means nothing typed into the demo survives a deploy.
- **Gatsby's model path is untested end-to-end.** There is no
  `OPENROUTER_API_KEY` in this workspace, so only the deterministic router has
  actually run. The router covers every case in the seed data and the model path
  degrades to it on any failure — but the model call itself is unproven here.
- **Google Drive sync is one-way and manual.** The paperwork index is
  transcribed from the real tracker and minutes, not synced. Live sync needs a
  service account with Drive access, which is a district IT decision.
- **The heat map's colours pass by construction, not by measurement.** It's a
  single-hue sequential ramp with a neutral zero step, which is the correct form
  and doesn't need a categorical-palette check. If categorical series get added
  later, run the palette validator before shipping them.
