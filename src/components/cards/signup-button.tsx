"use client";

import { useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cancelMySignup, signUpForOpportunity } from "@/components/student/actions";
import { BonusNote, bonusMathLabel } from "@/components/cards/bonus-badge";
import { cn } from "@/lib/utils";
import type { OpportunityStatus, ResolvedSignup } from "@/lib/types";

// QR generation is only needed after a successful signup. Keeping this client
// component behind the success branch removes qrcode.react from every initial
// board-card bundle without changing the confirmation flow.
const PostSignupModal = dynamic(
  () => import("@/components/telegram/post-signup-modal").then((mod) => mod.PostSignupModal),
  { ssr: false },
);

export interface SignupButtonProps {
  opportunityId: string;
  opportunityTitle: string;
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
  opportunityTitle,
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
  // Holds the just-created signup so the confirmation dialog has something to
  // show. Kept independent of the `existingSignup` prop on purpose: the
  // Server Action's response re-renders this route in the same round trip
  // (see revalidatePath in actions.ts), so by the time this state is set,
  // `existingSignup` may *already* be truthy too. The dialog below must not
  // live inside an `if (existingSignup)` branch or it would never appear —
  // that branch would already be the one taken.
  const [successSignup, setSuccessSignup] = useState<ResolvedSignup | null>(null);

  // One shift, one signup: everything below acts on this single opportunityId,
  // and there is no control anywhere that submits more than one. The bonus
  // note is per-date for the same reason.
  const bonusNote = <BonusNote hoursValue={hoursValue} bonusHours={bonusHours} className="mt-2" />;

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
          render={<Link href={`/login?next=${encodeURIComponent(returnTo)}`} />}
        >
          Sign Up
        </Button>
        {bonusNote}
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
            variant="outline"
            disabled={pending}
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
              // The confirmation modal is shared with the Telegram pitch and
              // takes only a slot label, so the gold-star maths is said here.
              // Only when there IS a bonus; a plain shift stays plain.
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
      {successDialog}
    </>
  );
}
