import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like the triage page: header, then the deck beside the fixed-width
 *  gestures legend, so the two-column layout doesn't snap into place when the
 *  cards arrive. */
export default function AdminTriageLoading() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
        <Skeleton className="h-72 w-full rounded-xl" />
        <section className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <div className="border-b border-border px-4 py-2.5">
            <Skeleton className="h-3 w-20" />
          </div>
          <div className="flex flex-col divide-y divide-border">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-1.5 px-4 py-2.5">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-36" />
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
