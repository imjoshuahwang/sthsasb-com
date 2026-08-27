import { Wide, PageHeader } from "@/components/shell/page-header";
import { AuditTable } from "@/components/admin/audit-table";
import { db } from "@/lib/data";
import { auditCategory } from "@/lib/audit";

export default async function AdminAuditPage(props: PageProps<"/admin/audit">) {
  const searchParams = await props.searchParams;
  const kind = typeof searchParams.kind === "string" ? searchParams.kind : "all";
  const events = await db.listAudit(500);

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Audit"
        subtitle="Every manual change, newest first — split by what kind of change it was."
      />
      <AuditTable
        events={events.map((e) => ({ ...e, kind: auditCategory(e.action) }))}
        initialKind={kind}
      />
    </Wide>
  );
}
