import { Container } from "@/components/shell/container";
import { OpportunityBoard } from "@/components/cards/opportunity-board";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { bucketOpportunities } from "@/lib/opportunity-buckets";

export default async function Home() {
  const [opportunities, session] = await Promise.all([db.listOpportunities(), getSession()]);

  // Only the signed-in student's own signups — never another student's.
  const mySignups = session ? await db.listSignupsForStudent(session.email) : [];
  const mine = Object.fromEntries(mySignups.map((s) => [s.opportunityId, s]));

  // This Server Component renders per request, so reading the clock here is
  // safe — it can't go stale inside a cached render.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const buckets = bucketOpportunities(opportunities, Date.now());

  return (
    <Container className="flex flex-col gap-5 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Opportunities</h1>
      <OpportunityBoard buckets={buckets} hasSession={!!session} mySignups={mine} />
    </Container>
  );
}
