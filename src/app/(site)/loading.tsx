import { Container } from "@/components/shell/container";
import { RuleSkeleton } from "@/components/shell/rule-skeleton";

export default function Loading() {
  return (
    <Container className="py-10">
      <RuleSkeleton rows={6} />
    </Container>
  );
}
