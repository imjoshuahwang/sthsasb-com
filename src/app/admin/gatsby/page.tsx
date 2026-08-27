import { db } from "@/lib/data";
import { schoolContext } from "@/lib/gatsby/school-context";
import { GatsbyManager } from "@/components/admin/gatsby-manager";

export default async function GatsbyPage() {
  const [tasks, messages, paperwork] = await Promise.all([db.listTasks(), db.listMessages(), db.listPaperwork()]);
  return <GatsbyManager tasks={tasks} messages={messages} paperwork={paperwork} driveUrl={schoolContext.driveUrl} />;
}
