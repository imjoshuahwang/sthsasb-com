import { db } from "@/lib/data";
import { OpportunitiesGrid } from "@/components/admin/opportunities-grid";

// Events with their shifts, not a flat shift list. `includeHidden` because
// this is the staff board — drafts and archived dates belong here.
export default async function AdminOpportunitiesPage() {
  const plans = await db.listEventPlans({ includeHidden: true });
  return <OpportunitiesGrid plans={plans} />;
}
