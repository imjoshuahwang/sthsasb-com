import Link from "next/link";
import { SignupButton } from "@/components/cards/signup-button";
import { formatOpportunityWhen, spotsLabel } from "@/components/cards/opportunity-format";
import { BonusBadge } from "@/components/cards/bonus-badge";
import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";

export interface OpportunityRowProps {
  opportunity: OpportunityWithCounts;
  hasSession: boolean;
  existingSignup: ResolvedSignup | null;
  returnTo: string;
}

/**
 * One hairline row of the board. The text side links to /o/[id] for the full
 * write-up; the signup control sits beside it (a sibling, never nested in the
 * link) so a student can sign up in one tap without opening the shift.
 */
export function OpportunityRow({ opportunity, hasSession, existingSignup, returnTo }: OpportunityRowProps) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4">
      <Link href={`/o/${opportunity.id}`} className="focus-ring transition-ui group min-w-0 flex-1 basis-56">
        <span className="block text-base font-medium leading-snug text-foreground underline-offset-4 group-hover:underline">
          {opportunity.title}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">
          {formatOpportunityWhen(opportunity.startsAt, opportunity.endsAt)} · {opportunity.location}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span>{opportunity.hoursValue}h</span>
          <BonusBadge bonusHours={opportunity.bonusHours} />
          <span>· {spotsLabel(opportunity)}</span>
        </span>
      </Link>
      <div className="shrink-0">
        <SignupButton
          opportunityId={opportunity.id}
          details={opportunity.details}
          status={opportunity.status}
          spotsLeft={opportunity.spotsLeft}
          endsAt={opportunity.endsAt}
          hoursValue={opportunity.hoursValue}
          bonusHours={opportunity.bonusHours}
          hasSession={hasSession}
          existingSignup={existingSignup}
          returnTo={returnTo}
        />
      </div>
    </li>
  );
}
