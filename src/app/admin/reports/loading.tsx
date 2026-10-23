import { Skeleton } from "@/components/ui/skeleton";

/** Shaped like Reports: title, three view buttons, filter row, then table rows. */
export default function AdminReportsLoading() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-7 w-28" />
      <div className="flex gap-1">
        <Skeleton className="h-8 w-28" /><Skeleton className="h-8 w-24" /><Skeleton className="h-8 w-20" />
      </div>
      <Skeleton className="h-9 w-full max-w-xl" />
      <div className="flex flex-col gap-px overflow-hidden rounded-xl border border-border">
        {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-11 w-full rounded-none" />)}
      </div>
    </div>
  );
}
