import { notFound } from "next/navigation";
import Link from "next/link";
import { Container } from "@/components/shell/container";
import { Badge } from "@/components/ui/badge";
import { SignupButton } from "@/components/cards/signup-button";
import { formatOpportunityWhen, formatShiftDayTime, spotsLabel } from "@/components/cards/opportunity-format";
import { BonusBadge } from "@/components/cards/bonus-badge";
import { db } from "@/lib/data";
import { getCachedPublicOpportunityDetail } from "@/lib/data/public-cache";
import { getSession } from "@/lib/auth";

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
  const isMultiDate = siblings.length > 1;

  return (
    <Container className="max-w-2xl py-10">
      <Link href="/" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
        ← Back to opportunities
      </Link>

      {isMultiDate && event ? (
        <p className="mt-3 text-sm text-muted-foreground">
          One date of{" "}
          <Link
            href={`/#event-${event.id}`}
            className="font-medium text-foreground underline underline-offset-2 hover:no-underline"
          >
            {event.name}
          </Link>{" "}
          · {siblings.length} dates
        </p>
      ) : null}

      <div className="mt-4 overflow-hidden rounded-xl border border-border bg-card shadow-xs">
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
            <Badge variant="ghost">{opportunity.hoursValue}h credit</Badge>
            <BonusBadge bonusHours={opportunity.bonusHours} />
            <Badge variant={opportunity.spotsLeft > 0 ? "outline" : "secondary"}>
              {spotsLabel(opportunity)}
            </Badge>
            <Badge variant="ghost">
              {opportunity.confirmedCount}/{opportunity.capacity} confirmed
              {opportunity.waitlistCount > 0 ? ` · ${opportunity.waitlistCount} waiting` : ""}
            </Badge>
          </div>

          <div className="pt-2">
            <SignupButton
              opportunityId={opportunity.id}
              status={opportunity.status}
              spotsLeft={opportunity.spotsLeft}
              hoursValue={opportunity.hoursValue}
              bonusHours={opportunity.bonusHours}
              hasSession={!!session}
              existingSignup={mySignup}
              returnTo={`/o/${opportunity.id}`}
            />
          </div>

          {isMultiDate && event ? (
            <div className="border-t border-border pt-4">
              <h2 className="text-sm font-medium text-foreground">All dates for this event</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Signing up above books this date only. To work another date, open it and sign up
                there too.
              </p>
              {event.welcomeMessage && event.welcomeMessage !== opportunity.description ? (
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {event.welcomeMessage}
                </p>
              ) : null}
              <ul className="mt-3 flex flex-col gap-1">
                {siblings.map((s) =>
                  s.id === opportunity.id ? (
                    <li
                      key={s.id}
                      className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border bg-muted/50 px-3 py-2"
                    >
                      <span className="text-sm font-medium text-foreground">
                        {formatShiftDayTime(s.startsAt)}
                      </span>
                      <Badge variant="secondary">You&rsquo;re viewing this date</Badge>
                      <BonusBadge bonusHours={s.bonusHours} />
                    </li>
                  ) : (
                    <li key={s.id}>
                      <Link
                        href={`/o/${s.id}`}
                        className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg px-3 py-2 transition-colors hover:bg-muted"
                      >
                        <span className="text-sm text-foreground">{formatShiftDayTime(s.startsAt)}</span>
                        <span className="text-xs text-muted-foreground">{spotsLabel(s)}</span>
                        <BonusBadge bonusHours={s.bonusHours} />
                      </Link>
                    </li>
                  ),
                )}
              </ul>
            </div>
          ) : null}
        </div>
      </div>
    </Container>
  );
}
