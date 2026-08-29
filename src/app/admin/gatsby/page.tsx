import { db } from "@/lib/data";
import { schoolContext } from "@/lib/gatsby/school-context";
import { adminEmails } from "@/lib/auth";
import { GatsbyManager } from "@/components/admin/gatsby-manager";

export default async function GatsbyPage() {
  const [tasks, messages, paperwork] = await Promise.all([db.listTasks(), db.listMessages(), db.listPaperwork()]);
  // The "advisor" message channel used to hardcode "Mr. Pham" — wrong for any
  // staff member signed in who isn't Pham, and stale the moment the district
  // changes who ADMIN_EMAILS points at. Resolve it from whoever the primary
  // admin account actually is instead.
  const [primaryAdminEmail] = adminEmails();
  const primaryAdmin = primaryAdminEmail ? await db.getAccount(primaryAdminEmail) : null;
  const advisorName = primaryAdmin?.name || "Advisor";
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
