import { Wide, PageHeader } from "@/components/shell/page-header";
import { ResetsList } from "@/components/admin/resets-list";
import { ops } from "@/lib/data/ops";

export default async function AdminResetsPage() {
  const resets = ops.listResets();
  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Password resets"
        subtitle="Approve or deny, and tell the student what happens next — in the same click."
      />
      <ResetsList
        pending={resets.filter((r) => r.status === "pending")}
        decided={resets.filter((r) => r.status !== "pending")}
      />
    </Wide>
  );
}
