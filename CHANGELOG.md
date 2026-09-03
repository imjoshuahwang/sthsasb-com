# Changelog

All notable changes to the STHS ASB portal are documented here.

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
