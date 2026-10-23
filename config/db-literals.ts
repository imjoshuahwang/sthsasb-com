// Values fixed by the database or by account identity, kept outside src/ so
// app code never spells a person's name (#161). Do not rename without a migration.

/** Accounts that must always be admins (see src/lib/students.ts). */
export const REQUIRED_ADMIN_EMAILS_LITERAL = ["phamma@esuhsd.org"] as const;
