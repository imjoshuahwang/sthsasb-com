# Changelog

All notable changes to the STHS ASB portal are documented here.

## [0.2.3.0] - 2026-09-03

### Added

- Make Hours → Students the canonical roster with instant typo-tolerant name and email search, keyboard result selection, sortable columns, responsive cards, accessible match highlighting, and a redirect from the duplicate student directory.
- Add shared CSS-first admin motion and loading primitives with reduced-motion support, stable skeleton geometry, focus-return helpers, and reusable dialog, toast, tooltip, tab, and navigation feedback.
- Clarify dashboard work queues with actionable metric destinations, contributor ranks and ties, event capacity and staffing states, and browser-local audit timestamps.

### Changed

- Give hours adjustments, attendance, signup removal, triage history, and audit filtering clearer pending, success, error, confirmation, count, and empty states while preserving existing authorization and data flows.
- Improve announcement, password, planner-date, calendar, and theme controls with required-state guidance, focused error summaries, school-timezone date rules, destructive confirmation, and accessible control labels.

### Fixed

- Preserve dialog centering during open and close motion, keep roster keyboard focus within rendered results, hydrate local dashboard timestamps safely, and stabilize announcement expiry dates across server and browser timezones.

## [0.2.2.0] - 2026-09-03

### Changed

- Stream independent Admin page data sooner and reuse request-local dashboard projections instead of waiting on avoidable server waterfalls.
- Page complete Supabase signup and hours reads so reports, leaderboards, and triage stay correct beyond the service's 1,000-row response cap.
- Bound Gatsby chat input, output, duration, and stream buffers while forwarding browser cancellation to the provider.
- Raise direct behavioral coverage of the changed application paths to 92% with auth, API, data, planner, and server-page regressions.

### Fixed

- Keep calendars, recurrence previews, and daylight-saving transitions pinned to the school's timezone, including nonexistent spring-forward times.
- Prevent stale or malformed sessions, invalid password hashes, and account deactivation from bypassing authentication checks.
- Preserve triage cards through fast, failed, cancelled, overlapping, and out-of-order client interactions.
- Stop triage undo from recording success after a Supabase cleanup failure, and redact unexpected Gatsby management errors.
- Update the vulnerable transitive `qs` package to its patched release.

## [0.2.1.0] - 2026-09-03

### Changed

- Make public, student, and admin pages feel faster by overlapping independent data reads and avoiding repeated list work during interaction.
- Load registration and QR-code tools only when they are opened, reducing the JavaScript needed for the initial home, login, and calendar views.
- Limit shared control animations and table scroll updates to the visual properties and edge changes that users can actually see.

### Tests

- Add a regression check proving that independent admin triage reads begin together.
- Exercise deferred searches, lazy-loaded registration and QR flows, board filters, mobile table fades, image loading attributes, and narrowed control transitions.

### Fixed

- Allow local production sign-out when the browser host and Next's reconstructed URL use safe aliases such as `127.0.0.1` and `localhost`, while still rejecting cross-origin requests.

## [0.2.0.0] - 2026-09-02

### Added

- Let staff correct a student’s registration settings, remove an incorrect signup with an explanation, and send a private note to that student.
- Show students an expandable Opportunities notification for staff notes, signup changes, and active general announcements.

### Removed

- Remove the Dashboard announcements input and the Settings Demo mode controls.

## [0.1.2.0] - 2026-09-02

### Fixed

- Prevent old login tabs from submitting obsolete sign-in actions after a deployment.
- Keep Mr. Pham's account in the administrator role even when the configured allowlist is stale.
- Send signed-in staff and administrators back to the Admin dashboard instead of showing their identity in the student navigation.

### Changed

- Document the live Admin page failures caused by unapplied production database migrations and the release checks needed to prevent another code/schema mismatch.

## [0.1.1.0] - 2026-09-02

### Fixed

- Keep the public and admin dashboards available when the application deploy reaches Vercel before the account-status database migration.
- Fully sign users out and prevent browser history from showing the previous user's private admin sidebar.
