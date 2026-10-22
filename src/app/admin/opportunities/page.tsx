import { Suspense } from "react";
import { db } from "@/lib/data";
import { OpportunitiesGrid } from "@/components/admin/opportunities-grid";
import { loadDayTypes } from "@/components/admin/opportunity-planner/load-day-types";
import { Skeleton } from "@/components/ui/skeleton";

// Events with their shifts, not a flat shift list. `includeHidden` because
// this is the staff board — drafts and archived dates belong here.
export default function AdminOpportunitiesPage() {
  return (
    <Suspense fallback={<OpportunitiesFallback />}>
      <OpportunitiesContent />
    </Suspense>
  );
}

async function OpportunitiesContent() {
  const [plans, dayTypes] = await Promise.all([db.listEventPlans({ includeHidden: true }), loadDayTypes()]);
  return <OpportunitiesGrid plans={plans} dayTypes={dayTypes} />;
}

function OpportunitiesFallback() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3"><Skeleton className="h-7 w-36" /><Skeleton className="h-9 w-28" /></div>
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-48 w-full rounded-xl" />)}
      </div>
    </div>
  );
}
