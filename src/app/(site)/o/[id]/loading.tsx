import { Container } from "@/components/shell/container";
import { Skeleton } from "@/components/ui/skeleton";

/** Non-content feedback shaped for the public opportunity detail page. */
export default function OpportunityDetailLoading() {
  return (
    <Container className="max-w-2xl py-10" aria-busy="true">
      <span className="sr-only" role="status">Loading opportunity</span>
      <Skeleton className="h-4 w-40" />
      <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <Skeleton className="h-36 w-full rounded-none sm:h-44" />
        <div className="flex flex-col gap-4 p-6">
          <div>
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="mt-2 h-4 w-48" />
            <Skeleton className="mt-1 h-4 w-36" />
          </div>
          <Skeleton className="h-16 w-full" />
          <div className="flex gap-2"><Skeleton className="h-6 w-20" /><Skeleton className="h-6 w-24" /></div>
          <Skeleton className="h-9 w-32" />
        </div>
      </div>
    </Container>
  );
}
