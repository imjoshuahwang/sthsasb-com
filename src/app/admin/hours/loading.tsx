import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like the hours sheet: title plus the students/staff toggle on the
 *  left, actions on the right, then the collapsible per-student rows. */
export default function AdminHoursLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-9 w-44 rounded-lg" />
          </div>
          <Skeleton className="h-9 w-64" />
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
