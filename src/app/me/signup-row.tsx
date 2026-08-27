"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cancelMySignup } from "@/components/student/actions";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

export function SignupRow({ signup }: { signup: ResolvedSignup & { opportunity: Opportunity } }) {
  const [pending, startTransition] = useTransition();
  // Cancelling is a second-click confirm (no AlertDialog primitive in this
  // app): first click arms it, second click within the window fires it.
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  return (
    <div className="flex flex-col gap-3 rounded-[11px] border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-sm font-medium text-foreground">{signup.opportunity.title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {formatOpportunityWhen(signup.opportunity.startsAt, signup.opportunity.endsAt)} ·{" "}
          {signup.opportunity.location}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Badge variant={signup.slot === "waitlist" ? "secondary" : "outline"}>
          {signup.slot === "waitlist" ? `Waitlist #${signup.position}` : "Confirmed"}
        </Badge>
        <Button
          variant={confirmingCancel ? "destructive" : "outline"}
          size="sm"
          disabled={pending}
          onClick={() => {
            if (!confirmingCancel) {
              setConfirmingCancel(true);
              return;
            }
            startTransition(async () => {
              const res = await cancelMySignup(signup.id, signup.opportunityId);
              if (!res.ok) toast.error(res.message);
              else toast.success("Signup cancelled.");
              setConfirmingCancel(false);
            });
          }}
          onBlur={() => setConfirmingCancel(false)}
        >
          {pending ? "Cancelling…" : confirmingCancel ? "Click to confirm" : "Cancel"}
        </Button>
      </div>
    </div>
  );
}
