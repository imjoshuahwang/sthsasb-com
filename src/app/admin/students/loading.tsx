import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like the student directory: title, the search + filter row, then
 *  table rows — so the nav in from the dashboard paints the real layout
 *  immediately instead of falling back to the generic /admin skeleton. */
export default function AdminStudentsLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-5 w-24" />
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-9 w-32" />
        </div>
        <div className="flex flex-col gap-px overflow-hidden rounded-xl border border-border">
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full rounded-none" />
          ))}
        </div>
      </div>
    </div>
  );
}
