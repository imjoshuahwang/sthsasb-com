import { db } from "@/lib/data";
import { schoolContext } from "@/lib/gatsby/school-context";
import { adminEmails, getSession } from "@/lib/auth";
import { GatsbyManager } from "@/components/admin/gatsby-manager";

export default async function GatsbyPage() {
  const [tasks, messages, paperwork, session] = await Promise.all([
    db.listTasks(),
    db.listMessages(),
    db.listPaperwork(),
    getSession(),
  ]);
  // The "advisor" message channel used to hardcode "Mr. Pham" — wrong for any
  // staff member signed in who isn't Pham, and stale the moment the district
  // changes who ADMIN_EMAILS points at. Resolve it from whoever the primary
  // admin account actually is instead.
  const [primaryAdminEmail] = adminEmails();
  const primaryAdmin = primaryAdminEmail ? await db.getAccount(primaryAdminEmail) : null;
  // If the primary admin is the one viewing, "Message <own name>" reads as
  // messaging yourself — use a generic label instead of the derived name.
  const viewerIsPrimaryAdmin = !!session && session.email === primaryAdminEmail;
  const advisorName = viewerIsPrimaryAdmin ? "Team notes" : primaryAdmin?.name || "Advisor";
  return (
    <GatsbyManager
      tasks={tasks}
      messages={messages}
      paperwork={paperwork}
      driveUrl={schoolContext.driveUrl}
      driveUrlMisconfigured={schoolContext.driveUrlMisconfigured}
      advisorName={advisorName}
    />
  );
}
