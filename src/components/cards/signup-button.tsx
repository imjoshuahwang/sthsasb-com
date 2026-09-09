"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cancelMySignup, signUpForOpportunity } from "@/components/student/actions";
import { BonusNote, bonusMathLabel } from "@/components/cards/bonus-badge";
import { cn } from "@/lib/utils";
import type { OpportunityStatus, ResolvedSignup } from "@/lib/types";

export interface SignupButtonProps {
  opportunityId: string;
  status: OpportunityStatus;
  spotsLeft: number;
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
  status,
  spotsLeft,
  hoursValue = 0,
  bonusHours = 0,
  hasSession,
  existingSignup,
  returnTo,
  className,
}: SignupButtonProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // One shift, one signup: everything below acts on this single opportunityId,
  // and there is no control anywhere that submits more than one. The bonus
  // note is per-date for the same reason.
  const bonusNote = <BonusNote hoursValue={hoursValue} bonusHours={bonusHours} className="mt-2" />;

  if (status === "closed") {
    return (
      <span className={cn("text-sm text-muted-foreground", className)}>Signups are closed.</span>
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
        <div className={cn("flex items-center justify-between gap-3", className)}>
          <span className="text-sm font-medium text-foreground">
            {existingSignup.slot === "waitlist" ? `Waitlist #${existingSignup.position}` : "You're confirmed"}
          </span>
          <Button
            variant="outline"
            loading={pending}
            onClick={() => {
              startTransition(async () => {
                const res = await cancelMySignup(existingSignup.id, opportunityId);
                if (!res.ok) toast.error(res.message);
                else toast.success("Signup cancelled.");
              });
            }}
          >
            {pending ? "Cancelling…" : "Cancel"}
          </Button>
        </div>
        {bonusHours > 0 ? (
          <p className="mt-2 flex items-start gap-1.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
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
