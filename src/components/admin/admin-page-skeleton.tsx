import { MOTION_CLASS } from "@/lib/motion";
import { Skeleton } from "@/components/ui/skeleton";

/** Shared geometry vocabulary for App Router loading boundaries. */
export function AdminPageSkeleton({
  variant = "dashboard",
}: {
  variant?: "dashboard" | "table" | "detail";
}) {
  if (variant === "table") return <TableSkeleton />;
  if (variant === "detail") return <DetailSkeleton />;

  return (
    <section className={`${MOTION_CLASS.skeleton} flex flex-col gap-6`} aria-label="Loading admin content">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => <Skeleton key={index} className="h-20 rounded-xl" />)}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => <PanelSkeleton key={index} />)}
      </div>
    </section>
  );
}

function TableSkeleton() {
  return (
    <section className={`${MOTION_CLASS.skeleton} flex flex-col gap-4`} aria-label="Loading table">
      <div className="flex items-center justify-between gap-3"><Skeleton className="h-7 w-32" /><Skeleton className="h-9 w-44" /></div>
      <div className="overflow-hidden rounded-xl border border-border">
        {Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-12 w-full rounded-none" />)}
      </div>
    </section>
  );
}

function DetailSkeleton() {
  return (
    <section className={`${MOTION_CLASS.skeleton} flex flex-col gap-4`} aria-label="Loading details">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-4 w-64" />
      <Skeleton className="h-56 w-full rounded-xl" />
    </section>
  );
}

function PanelSkeleton() {
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <div className="border-b border-border px-4 py-2.5"><Skeleton className="h-3 w-28" /></div>
      <div className="flex flex-col divide-y divide-border">
        {Array.from({ length: 4 }).map((_, index) => <div key={index} className="px-4 py-2.5"><Skeleton className="h-4 w-full" /></div>)}
      </div>
    </section>
  );
}
