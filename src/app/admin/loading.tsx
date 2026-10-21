import { RuleSkeleton } from "@/components/shell/rule-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Navigation skeleton for /admin and, as the segment's default boundary, any
 * nested admin route without its own loading.tsx. Hairline rows, not cards.
 */
export default function AdminLoading() {
  return (
    <section className="flex flex-col gap-6" aria-label="Loading admin content">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-64" />
      </div>
      <RuleSkeleton rows={6} />
    </section>
  );
}
