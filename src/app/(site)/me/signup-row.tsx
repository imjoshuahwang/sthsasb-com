"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cancelMySignup } from "@/components/student/actions";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { BonusBadge } from "@/components/cards/bonus-badge";
import { ADVISOR_LABEL } from "@/lib/copy";
import { canCancel } from "@/lib/data/core/signups";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

export function SignupRow({ signup }: { signup: ResolvedSignup & { opportunity: Opportunity } }) {
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [now] = useState(() => Date.now());
  const cancellable = canCancel({
    asStaff: false, attended: signup.attended, startsAt: signup.opportunity.startsAt, now,
  });

  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium text-foreground">{signup.opportunity.title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {formatOpportunityWhen(signup.opportunity.startsAt, signup.opportunity.endsAt)} ·{" "}
          {signup.opportunity.location}
        </p>
        {signup.opportunity.details ? <p className="mt-2 whitespace-pre-wrap break-words text-sm text-foreground">{signup.opportunity.details}</p> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <BonusBadge bonusHours={signup.opportunity.bonusHours} />
        <span className="label text-muted-foreground">
          {signup.slot === "waitlist" ? `Waitlist #${signup.position}` : "Confirmed"}
        </span>
        {confirming ? (
          <span role="group" aria-label="Confirm cancel" className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Cancel this signup?</span>
            <Button variant="ghost" size="sm" disabled={pending} onClick={() => setConfirming(false)}>
              Keep it
            </Button>
            <Button
              variant="outline"
              size="sm"
              loading={pending}
              onClick={() => {
                startTransition(async () => {
                  const res = await cancelMySignup(signup.id, signup.opportunityId);
                  if (!res.ok) toast.error(res.message);
                  else toast.success("Signup cancelled.");
                  setConfirming(false);
                });
              }}
            >
              {pending ? "Cancelling…" : "Yes, cancel"}
            </Button>
          </span>
        ) : !cancellable ? (
          <span className="text-xs text-muted-foreground">Ask {ADVISOR_LABEL}</span>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setConfirming(true)}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
