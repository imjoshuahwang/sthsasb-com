import { adminEmails, getSession } from "@/lib/auth";
import { db } from "@/lib/data";

export async function loadGatsbyContentData() {
  const [primaryAdminEmail] = adminEmails();
  const [messages, session, primaryAdmin] = await Promise.all([
    db.listMessages(),
    getSession(),
    primaryAdminEmail ? db.getAccount(primaryAdminEmail) : Promise.resolve(null),
  ]);
  // The "advisor" message channel used to hardcode "Mr. Pham" — wrong for any
  // staff member signed in who isn't Pham, and stale the moment the district
  // changes who ADMIN_EMAILS points at. Resolve it from whoever the primary
  // admin account actually is instead.
  // If the primary admin is the one viewing, "Message <own name>" reads as
  // messaging yourself — use a generic label instead of the derived name.
  const viewerIsPrimaryAdmin = !!session && session.email === primaryAdminEmail;
  const advisorName = viewerIsPrimaryAdmin ? "Team notes" : primaryAdmin?.name || "Advisor";

  return { messages, advisorName };
}
