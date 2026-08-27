"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PostSignupModal } from "@/components/telegram/post-signup-modal";
import { cancelMySignup, signUpForOpportunity } from "@/components/student/actions";
import { isSignupWindowClosed, SIGNUP_CLOSE_HOURS_BEFORE } from "@/lib/signup-policy";
import { cn } from "@/lib/utils";
import type { OpportunityStatus, ResolvedSignup } from "@/lib/types";

export interface SignupButtonProps {
  opportunityId: string;
  opportunityTitle: string;
  status: OpportunityStatus;
  /** ISO start time — used only to grey out new signups once the closing window has passed. Existing signups (cancel) are unaffected. */
  startsAt: string;
  spotsLeft: number;
  /** Waitlist size for this shift — turns "Cancel" into a swap when someone's actually waiting for the spot. */
  waitlistCount: number;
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
  opportunityTitle,
  status,
  startsAt,
  spotsLeft,
  waitlistCount,
  hasSession,
  existingSignup,
  returnTo,
  className,
}: SignupButtonProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Holds the just-created signup so the confirmation dialog has something to
  // show. Kept independent of the `existingSignup` prop on purpose: the
  // Server Action's response re-renders this route in the same round trip
  // (see revalidatePath in actions.ts), so by the time this state is set,
  // `existingSignup` may *already* be truthy too. The dialog below must not
  // live inside an `if (existingSignup)` branch or it would never appear —
  // that branch would already be the one taken.
  const [successSignup, setSuccessSignup] = useState<ResolvedSignup | null>(null);

  const successDialog = successSignup ? (
    <PostSignupModal
      open={!!successSignup}
      onClose={() => setSuccessSignup(null)}
      studentName={successSignup.studentName}
      slotLabel={
        successSignup.slot === "waitlist"
          ? `waitlist #${successSignup.position} for ${opportunityTitle}`
          : opportunityTitle
      }
    />
  ) : null;

  if (status === "closed") {
    return (
      <>
        <span className={cn("text-sm text-muted-foreground", className)}>Signups are closed.</span>
        {successDialog}
      </>
    );
  }

  if (!hasSession) {
    return (
      <>
        <Button
          className={className}
          nativeButton={false}
          render={<Link href={`/login?return=${encodeURIComponent(returnTo)}`} />}
        >
          Sign Up
        </Button>
        {successDialog}
      </>
    );
  }

  if (existingSignup) {
    // A confirmed spot with a waitlist behind it isn't a cancellation, it's a
    // swap: the first person waiting takes it the moment this one opens up,
    // with no admin in the loop. Naming that up front is the whole point —
    // "Cancel" reads like abandoning the shift, "Give up my spot" reads like
    // what's actually about to happen.
    const isSwap = existingSignup.slot === "confirmed" && waitlistCount > 0;
    return (
      <>
        <div className={cn("flex items-center justify-between gap-3", className)}>
          <span className="text-sm font-medium text-foreground">
            {existingSignup.slot === "waitlist" ? `Waitlist #${existingSignup.position}` : "You're confirmed"}
            {isSwap && (
              <span className="ml-1.5 block text-xs font-normal text-muted-foreground">
                {waitlistCount} student{waitlistCount === 1 ? "" : "s"} waiting for this spot
              </span>
            )}
          </span>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              startTransition(async () => {
                const res = await cancelMySignup(existingSignup.id, opportunityId);
                if (!res.ok) toast.error(res.message);
                else toast.success(isSwap ? "Done — your spot went to the next person on the waitlist." : "Signup cancelled.");
              });
            }}
          >
            {pending ? "Working…" : isSwap ? "Give up my spot" : "Cancel"}
          </Button>
        </div>
        {successDialog}
      </>
    );
  }

  // eslint-disable-next-line react-hooks/purity -- clock read only decides "is this past yet"; a stale read costs a re-render, never a wrong write
  if (isSignupWindowClosed(startsAt, Date.now())) {
    return (
      <>
        <span className={cn("text-sm text-muted-foreground", className)}>
          Signups closed — starts within {SIGNUP_CLOSE_HOURS_BEFORE}h.
        </span>
        {successDialog}
      </>
    );
  }

  const label = spotsLeft > 0 ? "Sign Up" : "Join Waitlist";

  return (
    <>
      <Button
        className={className}
        disabled={pending}
        onClick={() => {
          startTransition(async () => {
            const res = await signUpForOpportunity(opportunityId);
            if (res.ok) {
              setSuccessSignup(res.signup);
            } else if (res.reason === "unauthenticated") {
              router.push(`/login?return=${encodeURIComponent(returnTo)}`);
            } else {
              toast.error(res.message);
            }
          });
        }}
      >
        {pending ? "Signing up…" : label}
      </Button>
      {successDialog}
    </>
  );
}
