"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cancelMySignup } from "@/components/student/actions";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { BonusBadge } from "@/components/cards/bonus-badge";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

export function SignupRow({ signup }: { signup: ResolvedSignup & { opportunity: Opportunity } }) {
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium text-foreground">{signup.opportunity.title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {formatOpportunityWhen(signup.opportunity.startsAt, signup.opportunity.endsAt)} ·{" "}
          {signup.opportunity.location}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <BonusBadge bonusHours={signup.opportunity.bonusHours} />
        <Badge variant={signup.slot === "waitlist" ? "secondary" : "outline"}>
          {signup.slot === "waitlist" ? `Waitlist #${signup.position}` : "Confirmed"}
        </Badge>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              const res = await cancelMySignup(signup.id, signup.opportunityId);
              if (!res.ok) toast.error(res.message);
              else toast.success("Signup cancelled.");
            });
          }}
        >
          {pending ? "Cancelling…" : "Cancel"}
        </Button>
      </div>
    </div>
  );
}
