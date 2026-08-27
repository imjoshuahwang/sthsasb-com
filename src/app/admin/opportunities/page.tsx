import { Suspense } from "react";
import { Wide } from "@/components/shell/page-header";
import { OpportunitiesGrid } from "@/components/admin/opportunities-grid";
import { db } from "@/lib/data";

export default async function AdminOpportunitiesPage() {
  const opportunities = await db.listOpportunities({ includeHidden: true });
  return (
    <Wide>
      {/* useSearchParams inside the grid needs a Suspense boundary. */}
      <Suspense fallback={null}>
        <OpportunitiesGrid opportunities={opportunities} />
      </Suspense>
    </Wide>
  );
}
