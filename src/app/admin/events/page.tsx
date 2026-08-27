import { db } from "@/lib/data";
import { OpportunitiesGrid } from "@/components/admin/opportunities-grid";

// This used to live at /admin itself — moved here once /admin became the
// real dashboard home. Same page, same component, new address.
export default async function AdminEventsPage() {
  const opportunities = await db.listOpportunities({ includeHidden: true });
  return <OpportunitiesGrid opportunities={opportunities} />;
}
