"use client";

// Self-contained post-signup modal: confirms the spot, then pitches doing the
// next one over Telegram (Connect button + QR, same URL). No page coupling —
// import PostSignupModal and drive it with local `open` state; onOpenChange
// (backdrop click, Escape, the footer close button) all funnel into onClose.
//
// slotLabel contract: the phrase that fills the headline. Pass just the
// opportunity title for a confirmed spot ("Club Rush Setup" ->
// "You're in for Club Rush Setup"). Pass anything containing the word
// "waitlist" for the waitlist variant ("waitlist #2 for Club Rush Setup",
// "Waitlist — Club Rush Setup") and the leading "waitlist ..." bit is
// stripped back out to just the opportunity title for the sentence.

import * as React from "react";
import { QRCodeSVG } from "qrcode.react";
import { CheckCircle2, Clock3, Send } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface PostSignupModalProps {
  open: boolean;
  onClose: () => void;
  studentName: string;
  slotLabel: string;
}

const TELEGRAM_BOT_USERNAME = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || "gatsby";
const TELEGRAM_URL = `https://t.me/${TELEGRAM_BOT_USERNAME}?start=web`;

function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || fullName;
}

function slotCopy(slotLabel: string) {
  const isWaitlist = /waitlist/i.test(slotLabel);
  if (isWaitlist) {
    const title =
      slotLabel.replace(/waitlist\s*#?\d*\s*[-–—·:]?\s*(for\s+)?/i, "").trim() || slotLabel;
    return {
      headline: `You're on the waitlist for ${title}`,
      description: "We'll text you the second a spot opens up.",
      Icon: Clock3,
      celebrate: false,
    };
  }
  return {
    headline: `You're in for ${slotLabel}`,
    description: "See you there.",
    Icon: CheckCircle2,
    celebrate: true,
  };
}

export function PostSignupModal({ open, onClose, studentName, slotLabel }: PostSignupModalProps) {
  const { headline, description, Icon, celebrate } = slotCopy(slotLabel);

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
            {/* Confirmed spots get the fade/rotate/bob celebration; the
                waitlist clock icon stays still — it isn't good news yet. */}
            <Icon className={celebrate ? "t-success-check size-5" : "size-5"} data-state={celebrate ? "in" : undefined} />
          </div>
          <DialogTitle className="text-lg">{headline}</DialogTitle>
          <DialogDescription>
            Thanks, {firstName(studentName)} — {description}
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border bg-muted/40 p-4">
          <p className="text-sm font-medium text-foreground">Next time, do this by text.</p>
          <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
            <a
              href={TELEGRAM_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(buttonVariants({ variant: "default", size: "lg" }), "w-full gap-2 sm:w-auto")}
            >
              <Send className="size-4" />
              Connect via Telegram
            </a>
            <div className="flex shrink-0 items-center justify-center rounded-lg bg-white p-2 ring-1 ring-foreground/10">
              <QRCodeSVG value={TELEGRAM_URL} size={96} level="M" marginSize={0} title="Connect via Telegram" />
            </div>
          </div>
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Maybe later</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
