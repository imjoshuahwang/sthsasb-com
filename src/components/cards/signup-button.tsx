"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cancelMySignup, signUpForOpportunity } from "@/components/student/actions";
import { BonusNote, bonusMathLabel } from "@/components/cards/bonus-badge";
import { cn } from "@/lib/utils";
import type { OpportunityStatus, ResolvedSignup } from "@/lib/types";

export interface SignupButtonProps {
  opportunityId: string;
  details?: string;
  status: OpportunityStatus;
  spotsLeft: number;
  /** When the shift ends; once past, the control reads "Ended". */
  endsAt?: string;
  /** Base credit for THIS dated shift. */
  hoursValue?: number;
  /** ADDITIVE bonus on top of hoursValue for this one date. 0 (the legacy
   *  value) renders nothing anywhere below. */
  bonusHours?: number;
  /** Whether the viewer has a session at all — controls the "go sign in" path. */
  hasSession: boolean;
  /** The signed-in student's own signup for this opportunity, if any. Never another student's. */
  existingSignup: ResolvedSignup | null;
  /** Where /login should send the student back to after signing in. */
  returnTo: string;
  className?: string;
}

export function SignupButton({
  opportunityId,
  details,
  status,
  spotsLeft,
  endsAt,
  hoursValue = 0,
  bonusHours = 0,
  hasSession,
  existingSignup,
  returnTo,
  className,
}: SignupButtonProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  // One shift, one signup: everything below acts on this single opportunityId,
  // and there is no control anywhere that submits more than one. The bonus
  // note is per-date for the same reason.
  const bonusNote = <BonusNote hoursValue={hoursValue} bonusHours={bonusHours} className="mt-2" />;

  if (status === "closed") {
    return (
      <span className={cn("text-sm text-muted-foreground", className)}>Signups are closed.</span>
    );
  }

  if (hasEnded(endsAt)) {
    return (
      <span className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
        {existingSignup ? <StatusChip signup={existingSignup} /> : null}
        Ended
      </span>
    );
  }

  if (!hasSession) {
    return (
      <>
        <Button
          className={className}
          nativeButton={false}
          render={<Link href={`/login?next=${encodeURIComponent(returnTo)}`} />}
        >
          Sign Up
        </Button>
        {bonusNote}
      </>
    );
  }

  if (existingSignup) {
    return (
      <>
        <div className={cn("flex flex-wrap items-center justify-between gap-x-3 gap-y-2", className)}>
          <StatusChip signup={existingSignup} />
          {confirming ? (
            <div role="group" aria-label="Confirm cancel" className="flex items-center gap-2">
              <span className="text-sm text-foreground">Cancel this signup?</span>
              <Button
                variant="outline"
                loading={pending}
                onClick={() => {
                  startTransition(async () => {
                    const res = await cancelMySignup(existingSignup.id, opportunityId);
                    if (!res.ok) toast.error(res.message);
                    else toast.success("Signup cancelled.");
                    setConfirming(false);
                  });
                }}
              >
                {pending ? "Cancelling…" : "Yes, cancel"}
              </Button>
              <Button variant="ghost" disabled={pending} onClick={() => setConfirming(false)}>
                Keep
              </Button>
            </div>
          ) : (
            <Button variant="outline" onClick={() => setConfirming(true)}>
              Cancel
            </Button>
          )}
        </div>
        {bonusHours > 0 ? (
          <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-amber-800 ">
            <Star aria-hidden="true" className="mt-px size-3.5 shrink-0 fill-amber-400 text-amber-500" />
            <span className="min-w-0">
              Bonus hours locked in for this date — {bonusMathLabel(hoursValue, bonusHours)} once your
              attendance is confirmed.
            </span>
          </p>
        ) : null}
      </>
    );
  }

  const label = spotsLeft > 0 ? "Sign Up" : "Join Waitlist";

  return (
    <>
      <Button
        className={className}
        loading={pending}
        onClick={() => {
          startTransition(async () => {
            const res = await signUpForOpportunity(opportunityId);
            if (res.ok) {
              if (details) toast.success(res.signup.slot === "waitlist" ? "Added to waitlist" : "Signup confirmed", { description: details });
              if (bonusHours > 0) {
                toast.success(`Bonus hours: ${bonusMathLabel(hoursValue, bonusHours)}.`);
              }
            } else if (res.reason === "unauthenticated") {
              router.push(`/login?next=${encodeURIComponent(returnTo)}`);
            } else {
              toast.error(res.message);
            }
          });
        }}
      >
        {pending ? "Signing up…" : label}
      </Button>
      {bonusNote}
    </>
  );
}

function StatusChip({ signup }: { signup: ResolvedSignup }) {
  return signup.slot === "waitlist" ? (
    <Badge variant="outline">Waitlisted #{signup.position}</Badge>
  ) : (
    <Badge variant="secondary">You&apos;re in</Badge>
  );
}

function hasEnded(endsAt?: string) {
  return !!endsAt && new Date(endsAt).getTime() < Date.now();
}
