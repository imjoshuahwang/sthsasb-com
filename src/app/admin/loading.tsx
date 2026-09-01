import { Skeleton } from "@/components/ui/skeleton";

/**
 * Navigation skeleton for /admin (the dashboard) and, as the segment's default
 * boundary, for any nested admin route that hasn't got its own loading.tsx.
 *
 * Shaped like the dashboard — title bar, metric row, 3-up panel grid — because
 * that's the page this boundary is hit on most and a generic stack of bars read
 * as "something is broken" rather than "this is about to be the dashboard".
 * The pages navigated to most from here (students, hours, triage) each define
 * their own loading.tsx and never see this one.
 */
export default function AdminLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-64" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-20 rounded-xl" />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <PanelSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

/** Matches the real Panel: a titled bar over its own bordered surface, so the
 *  chrome doesn't jump when the data arrives. */
function PanelSkeleton() {
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <div className="border-b border-border px-4 py-2.5">
        <Skeleton className="h-3 w-28" />
      </div>
      <div className="flex flex-col divide-y divide-border">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="px-4 py-2.5">
            <Skeleton className="h-4 w-full" />
          </div>
        ))}
      </div>
    </section>
  );
}
