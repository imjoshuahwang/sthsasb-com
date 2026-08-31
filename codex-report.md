# Waves 4A and 4B report — admin exclusions and demo walkthrough

## Outcome

Completed both requested Waves 4A and 4B from `HANDOFF.md`.

- Admin addresses in `ADMIN_EMAILS` are now neither students nor staff for
  population predicates, leaderboard ranks, staff headcounts, Hours rows, or
  the Google Sheet export. `isAdminEmail` lives in the pure student/population
  module and is re-exported from auth, so the data reducer does not import
  `next/headers`.
- Settings now has a persisted, client-only Demo tab. When enabled it replaces
  triage, Hours, Signups, and Students with believable local sample data.
  Triage decisions only update local UI; manual-hour controls, grade changes,
  student links, signup removal, and attendance checkboxes are disabled or
  absent. No demo ID reaches a server action or data backend.
- Admin first-login onboarding is a five-step Dialog tour, persisted per email
  in localStorage. It takes an admin through Dashboard, Triage, Opportunities,
  Hours, and Calendar without adding a dependency.

## Files changed

- `src/lib/students.ts`, `src/lib/auth/index.ts`, `src/lib/data/derive.ts` —
  shared admin classification and admin-free leaderboard derivation
- `src/app/admin/hours/page.tsx`, `src/lib/sheetexport/export.ts`,
  `src/lib/types.ts` — exclude administrators from Hours and exported totals
- `src/components/admin/admin-experience.tsx` — client-only demo data/context,
  Settings toggle, and persisted walkthrough
- `src/components/shell/app-shell.tsx`, `src/app/admin/settings/page.tsx` —
  make the experience available across the admin shell and Settings
- `src/components/admin/triage-deck.tsx`, `hours-sheet.tsx`, `signups-view.tsx`,
  and `src/app/admin/students/student-directory.tsx` — render demo data and
  remove every write path while it is enabled

## Verification receipts

```text
$ npx tsc --noEmit && npx eslint src/ && git diff --check
# exit 0
```

Focused reducer proof, with Mr. Pham deliberately given 90 hours:

```text
$ ADMIN_EMAILS='phamm@esuhsd.org' node ...buildLeaderboard(...)
{"studentCount":1,"staffEarnerCount":1,"staffTop":[{"displayName":"Dana A.","hours":5}],"topStudent":{"displayName":"Casey N.","hours":3},"excludedNonStudents":1}
```

Mr. Pham does not appear in either population or any hours total; the regular
staff member remains the only staff earner.

Browser proof against `npm run dev -- --webpack` on the mock backend:

```text
# Demo on, /admin/triage
Attendance 1
Staffing 1
Club reviews 1
Hours requests 1

# Demo on, /admin/hours
students (3)  staff (1)
Maya Patel ... Demo student ... 14.5h
Liam Chen ... Demo student ... 9h
Sofia Garcia ... Demo student ... 6.5h
```

```text
# Demo on, /admin/signups
Spirit Week poster crew — Sep 1
3/6 confirmed · 1 waitlisted · ASB room
Maya Patel ... Demo record
Liam Chen ... Demo record
Sofia Garcia ... Demo record

# Browser accessibility snapshot
@e6 [checkbox] [disabled]
@e7 [checkbox] [disabled]
@e8 [checkbox] [disabled]
```

```text
# Demo off, same mock backend immediately returns actual data
Hours
students (8)  staff (0)
Casey Nguyen ... 9.5h
Alex Tran ... 6h
...

# First-login walkthrough
Getting started · 1/5  Your dashboard
click Next
http://localhost:3000/admin/triage
Getting started · 2/5  Clear decisions first
```

## Notes / boundaries

- The mock seed has no administrator in `listStudents()` unless that person
  has activity, so the focused reducer proof supplies Mr. Pham's hours rather
  than pretending the existing mock screen alone demonstrates the regression.
- The local browser reported the existing webpack/HMR WebSocket errors. Pages
  still rendered with HTTP 200; this is the known dev-server/browser-daemon
  issue documented in the handoff, not a product regression.
- Demo mode and the walkthrough use `localStorage`; no database schema,
  Supabase write, or package dependency was added.
