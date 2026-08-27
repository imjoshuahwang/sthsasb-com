"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PostSignupSlot } from "@/components/student/post-signup-slot";
import { cancelMySignup, signUpForOpportunity } from "@/components/student/actions";
import { cn } from "@/lib/utils";
import type { OpportunityStatus, ResolvedSignup } from "@/lib/types";

export interface SignupButtonProps {
  opportunityId: string;
  opportunityTitle: string;
  status: OpportunityStatus;
  spotsLeft: number;
  /** Whether the viewer has a session at all — controls the "go sign in" path. */
  hasSession: boolean;
  /** The signed-in student's own signup for this opportunity, if any. Never another student's. */
  existingSignup: ResolvedSignup | null;
  /** Where /login should send the student back to after signing in. */
  returnTo: string;
  /** Passed straight through to the post-signup confirmation card. */
  startsAt: string;
  endsAt: string;
  location: string;
  hoursValue: number;
  className?: string;
}

export function SignupButton({
  opportunityId,
  opportunityTitle,
  status,
  spotsLeft,
  hasSession,
  existingSignup,
  returnTo,
  startsAt,
  endsAt,
  location,
  hoursValue,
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
  // Cancelling is a second-click confirm (no AlertDialog primitive in this
  // app): first click arms it, second click within the window fires it.
  const [confirmingCancel, setConfirmingCancel] = useState(false);

  const successDialog = successSignup ? (
    <PostSignupSlot
      open={!!successSignup}
      onClose={() => setSuccessSignup(null)}
      signup={successSignup}
      opportunityTitle={opportunityTitle}
      startsAt={startsAt}
      endsAt={endsAt}
      location={location}
      hoursValue={hoursValue}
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
    return (
      <>
        <div className={cn("flex items-center justify-between gap-3", className)}>
          <span className="text-sm font-medium text-foreground">
            {existingSignup.slot === "waitlist" ? `Waitlist #${existingSignup.position}` : "You're confirmed"}
          </span>
          <Button
            variant={confirmingCancel ? "destructive" : "outline"}
            disabled={pending}
            onClick={() => {
              if (!confirmingCancel) {
                setConfirmingCancel(true);
                return;
              }
              startTransition(async () => {
                const res = await cancelMySignup(existingSignup.id, opportunityId);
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
