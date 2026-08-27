import { notFound } from "next/navigation";
import Link from "next/link";
import { Container } from "@/components/shell/container";
import { Badge } from "@/components/ui/badge";
import { SignupButton } from "@/components/cards/signup-button";
import { formatOpportunityWhen, spotsLabel } from "@/components/cards/opportunity-format";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";

export default async function OpportunityDetailPage(props: PageProps<"/o/[id]">) {
  const { id } = await props.params;
  const [opportunity, session] = await Promise.all([db.getOpportunity(id), getSession()]);

  // Only "open" and "closed" opportunities are ever linked from the board —
  // draft/scheduled/archived items aren't published to students yet.
  if (!opportunity || (opportunity.status !== "open" && opportunity.status !== "closed")) {
    notFound();
  }

  // The signed-in student's own signup for this opportunity, if any — never
  // another student's. We never fetch or render the full roster here.
  const mySignup = session
    ? (await db.listSignupsForStudent(session.email)).find((s) => s.opportunityId === id) ?? null
    : null;

  return (
    <Container className="max-w-2xl py-10">
      <Link href="/" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
        ← Back to opportunities
      </Link>

      <div className="mt-4 overflow-hidden rounded-[11px] border border-border bg-card shadow-xs">
        <div className="h-36 w-full sm:h-44" style={{ backgroundColor: opportunity.color }}>
          {opportunity.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={opportunity.imageUrl} alt="" className="h-full w-full object-cover" />
          ) : null}
        </div>

        <div className="flex flex-col gap-4 p-6">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-foreground">{opportunity.title}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {formatOpportunityWhen(opportunity.startsAt, opportunity.endsAt)}
            </p>
            <p className="text-sm text-muted-foreground">{opportunity.location}</p>
          </div>

          <p className="text-sm leading-relaxed text-foreground">{opportunity.description}</p>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="ghost">{opportunity.hoursValue}h</Badge>
            <Badge variant={opportunity.spotsLeft > 0 ? "outline" : "secondary"}>
              {spotsLabel(opportunity)}
            </Badge>
            <Badge variant="ghost">
              {opportunity.confirmedCount}/{opportunity.capacity} confirmed
              {opportunity.waitlistCount > 0 ? ` · ${opportunity.waitlistCount} waiting` : ""}
            </Badge>
          </div>
          <p className="-mt-2 text-xs text-muted-foreground">
            Hours are credited after Mr. Pham marks you attended — not at signup.
          </p>

          <div className="pt-2">
            <SignupButton
              opportunityId={opportunity.id}
              opportunityTitle={opportunity.title}
              status={opportunity.status}
              spotsLeft={opportunity.spotsLeft}
              hasSession={!!session}
              existingSignup={mySignup}
              returnTo={`/o/${opportunity.id}`}
              startsAt={opportunity.startsAt}
              endsAt={opportunity.endsAt}
              location={opportunity.location}
              hoursValue={opportunity.hoursValue}
            />
          </div>
        </div>
      </div>
    </Container>
  );
}
