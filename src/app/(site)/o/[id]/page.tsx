import { notFound } from "next/navigation";
import Link from "next/link";
import { Container } from "@/components/shell/container";
import { BackLink } from "@/components/shell/back-link";
import { SignupButton } from "@/components/cards/signup-button";
import { formatOpportunityWhen, formatShiftDayTime, spotsLabel } from "@/components/cards/opportunity-format";
import { BonusBadge, formatHoursNumber } from "@/components/cards/bonus-badge";
import { db } from "@/lib/data";
import { getCachedPublicOpportunityDetail } from "@/lib/data/public-cache";
import { getSession } from "@/lib/auth";

function Row({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-x-4 py-3 sm:grid-cols-[9rem_1fr]">
      <dt className="label pt-0.5 text-muted-foreground">{term}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  );
}

function isUpcoming(startsAt: string) {
  return new Date(startsAt).getTime() > Date.now();
}

export default async function OpportunityDetailPage(props: PageProps<"/o/[id]">) {
  const { id } = await props.params;
  // [id] is still an OPPORTUNITY id — one dated shift and the only signup
  // target. This public read deliberately excludes planner series and hidden
  // shifts while retaining the visible sibling dates the page displays.
  const detailPromise = getCachedPublicOpportunityDetail(id);
  const session = await getSession();
  const signupsPromise = session ? db.listSignupsForStudent(session.email) : Promise.resolve([]);
  const [detail, signups] = await Promise.all([detailPromise, signupsPromise]);

  if (!detail || (detail.opportunity.status !== "open" && detail.opportunity.status !== "closed")) notFound();
  const opportunity = detail.opportunity;

  // The signed-in student's own signup for this opportunity, if any — never
  // another student's. We never fetch or render the full roster here.
  const mySignup = signups.find((s) => s.opportunityId === id) ?? null;
  const siblings = detail.siblings;
  const event = detail.event;
  const slipOnFile = event?.requiresSlip && session ? await db.getSlipStatus(session.email) : null;
  const isMultiDate = siblings.length > 1;

  return (
    <Container className="max-w-2xl pt-10">
      <BackLink href="/">Back to opportunities</BackLink>

      <h1 className="mt-4 text-3xl font-light leading-tight tracking-tight text-foreground">{opportunity.title}</h1>
      {isMultiDate && event ? (
        <p className="mt-2 text-sm text-muted-foreground">
          One date of{" "}
          <Link href={`/#event-${event.id}`} className="font-medium text-foreground underline underline-offset-4 hover:no-underline">
            {event.name}
          </Link>{" "}
          · {siblings.length} dates
        </p>
      ) : null}

      <dl className="mt-6 divide-y divide-border border-y border-border">
        <Row term="When">{formatOpportunityWhen(opportunity.startsAt, opportunity.endsAt)}</Row>
        <Row term="Where">{opportunity.location}</Row>
        <Row term="Credit">
          {formatHoursNumber(opportunity.hoursValue)}h <BonusBadge bonusHours={opportunity.bonusHours} />
        </Row>
        <Row term="Spots">
          {spotsLabel(opportunity)}
          <span className="block text-muted-foreground">
            {opportunity.confirmedCount}/{opportunity.capacity} confirmed
            {opportunity.waitlistCount > 0 ? ` · ${opportunity.waitlistCount} waiting` : ""}
          </span>
        </Row>
        <Row term="About">
          <span className="leading-relaxed">{opportunity.description}</span>
        </Row>
      </dl>

      {isMultiDate && event ? (
        <section className="mt-8">
          <h2 className="label text-muted-foreground">All dates for this event</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Signing up books this date only. To work another date, open it and sign up there too.
          </p>
          {event.welcomeMessage && event.welcomeMessage !== opportunity.description ? (
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{event.welcomeMessage}</p>
          ) : null}
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {siblings.map((s) =>
              s.id === opportunity.id ? (
                <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                  <span className="text-sm font-medium text-foreground">{formatShiftDayTime(s.startsAt)}</span>
                  <span className="label text-muted-foreground">You&rsquo;re viewing this date</span>
                  <BonusBadge bonusHours={s.bonusHours} />
                </li>
              ) : (
                <li key={s.id}>
                  <Link href={`/o/${s.id}`} className="focus-ring flex flex-wrap items-center gap-x-3 gap-y-1 py-3 hover:text-primary">
                    <span className="text-sm text-foreground">{formatShiftDayTime(s.startsAt)}</span>
                    <span className="text-sm text-muted-foreground">{spotsLabel(s)}</span>
                    <BonusBadge bonusHours={s.bonusHours} />
                  </Link>
                </li>
              ),
            )}
          </ul>
        </section>
      ) : null}

      <div className="sticky bottom-0 -mx-6 mt-8 border-t border-border bg-background px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        {event?.requiresSlip ? (
          <p className="mb-2 text-sm font-medium text-foreground">
            {slipOnFile === null ? "Permission slip required" : slipOnFile ? "Permission slip on file" : "Permission slip needed"}
          </p>
        ) : null}
        <SignupButton
          opportunityId={opportunity.id}
          status={opportunity.status}
          spotsLeft={opportunity.spotsLeft}
          hoursValue={opportunity.hoursValue}
          bonusHours={opportunity.bonusHours}
          hasSession={!!session}
          existingSignup={mySignup}
          startsAt={opportunity.startsAt}
          moveOptions={siblings.filter((s) => s.id !== opportunity.id && s.status === "open" && s.spotsLeft > 0 && isUpcoming(s.startsAt))}
          returnTo={`/o/${opportunity.id}`}
          className="w-full"
        />
      </div>
    </Container>
  );
}
