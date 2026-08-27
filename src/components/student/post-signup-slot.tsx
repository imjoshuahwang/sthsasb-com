"use client";

import { CheckCircle2, Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import type { ResolvedSignup } from "@/lib/types";

export interface PostSignupSlotProps {
  open: boolean;
  onClose: () => void;
  signup: ResolvedSignup;
  opportunityTitle: string;
  startsAt: string;
  endsAt: string;
  location: string;
  hoursValue: number;
}

/**
 * Clean, Telegram-free confirmation shown right after a student signs up (or
 * joins the waitlist). Deliberately spells out that hours aren't awarded
 * yet — only Mr. Pham marking attendance does that.
 */
export function PostSignupSlot({
  open,
  onClose,
  signup,
  opportunityTitle,
  startsAt,
  endsAt,
  location,
  hoursValue,
}: PostSignupSlotProps) {
  const isWaitlist = signup.slot === "waitlist";
  const Icon = isWaitlist ? Clock3 : CheckCircle2;
  const headline = isWaitlist
    ? `You're on the waitlist for ${opportunityTitle} (#${signup.position})`
    : `You're in for ${opportunityTitle}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(next: boolean) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Icon className="size-5" />
          </div>
          <DialogTitle className="text-lg">{headline}</DialogTitle>
          <DialogDescription>
            {formatOpportunityWhen(startsAt, endsAt)} · {location}
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          You&apos;ll earn {hoursValue}h once Mr. Pham marks you attended — signing up doesn&apos;t credit
          hours yet.
        </p>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Got it</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
