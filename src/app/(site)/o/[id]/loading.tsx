import { Container } from "@/components/shell/container";
import { Skeleton } from "@/components/ui/skeleton";
import { RuleSkeleton } from "@/components/shell/rule-skeleton";

/** Non-content feedback shaped for the public opportunity detail page. */
export default function OpportunityDetailLoading() {
  return (
    <Container className="max-w-2xl pt-10" aria-busy="true">
      <span className="sr-only" role="status">Loading opportunity</span>
      <Skeleton className="h-4 w-40" />
      <Skeleton className="mt-4 h-8 w-2/3" />
      <div className="mt-6">
        <RuleSkeleton rows={5} />
      </div>
    </Container>
  );
}
