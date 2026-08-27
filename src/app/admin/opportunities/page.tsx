import { db } from "@/lib/data";
import { OpportunitiesGrid } from "@/components/admin/opportunities-grid";

export default async function AdminOpportunitiesPage() {
  const opportunities = await db.listOpportunities({ includeHidden: true });
  return <OpportunitiesGrid opportunities={opportunities} />;
}
