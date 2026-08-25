import { db } from "@/lib/data";
import { AuditTable } from "@/components/admin/audit-table";

export default async function AdminAuditPage() {
  const events = await db.listAudit(200);
  return <AuditTable events={events} />;
}
