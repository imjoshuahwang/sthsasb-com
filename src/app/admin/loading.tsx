import { Skeleton } from "@/components/ui/skeleton";

/**
 * Instant loading UI for every /admin/* route — this segment's Suspense
 * boundary covers all nested admin pages that don't define their own
 * loading.tsx, so a slow data fetch (e.g. a real backend instead of the
 * in-process mock) shows a skeleton instead of a blank page mid-navigation.
 *
 * Deliberately generic (title bar + a few content blocks) rather than
 * shaped like any one page — this same boundary covers the dashboard,
 * tables, the kanban board, and the calendar, and a skeleton that only
 * resembled one of those would look like a layout glitch on the others.
 */
export default function AdminLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-6 w-40" />
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
