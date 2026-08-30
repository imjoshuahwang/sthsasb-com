// Feature-level visibility rules that aren't role checks.
//
// `getSession()` (./index.ts) answers "who is this and what role do they
// have". This file answers the narrower question "should this person see this
// particular thing", for cases where the answer isn't simply the role — today
// that's the STHS Google Drive link, which crosses the staff/student line
// (exec board officers need it; plain staff don't get it by default).
//
// One helper, four call sites: the admin sidebar's Integrations popover,
// /admin/settings → Integrations, the student sidebar's profile dropdown, and
// the Gatsby page's Drive button. They used to duplicate both the link and its
// misconfiguration warning with no gate at all.

import type { SessionUser, StudentProfile } from "@/lib/types";

/**
 * The STHS Drive holds real district paperwork — bell schedules, the ASB
 * constitution, event plans, signed forms. It is not a student resource.
 *
 * Visible to: admins (Mr. Pham and anyone in ADMIN_EMAILS), and students
 * holding one of the five school-wide Exec Board seats. Deliberately NOT
 * visible to: class officers (grade-level seats), plain staff, plain
 * students, and signed-out visitors.
 *
 * Signed out (`session` null) is always false — never fall open.
 */
export function canSeeDrive({
  session,
  profile,
}: {
  session: SessionUser | null | undefined;
  profile?: StudentProfile | null;
}): boolean {
  if (!session) return false;
  if (session.isAdmin) return true;
  return profile?.officerScope === "exec_board";
}
