"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, RotateCw } from "lucide-react";
import { SignupButton } from "@/components/cards/signup-button";
import { SpotsBadge } from "@/components/cards/spots-badge";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { formatHours } from "@/lib/hours";
import { EASE_OUT } from "@/lib/ease";
import { cn } from "@/lib/utils";
import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";

export interface OpportunityCardProps {
  opportunity: OpportunityWithCounts;
  hasSession: boolean;
  existingSignup: ResolvedSignup | null;
  returnTo: string;
}

/**
 * Canvas-dashboard-style opportunity card. Tapping it flips in place: the
 * front is the at-a-glance summary, the back is the full write-up and the
 * Sign Up / Join Waitlist control.
 *
 * There is no "Tap for details" caption. It said out loud what the card was
 * already saying through its shape — and it did it in the one row that also
 * had to hold the capacity badge, which is how that badge ended up clipped.
 * The affordance is now the flip glyph in the corner: it spins on hover, has a
 * real accessible name, and takes no horizontal space away from the badge.
 */
export function OpportunityCard({ opportunity, hasSession, existingSignup, returnTo }: OpportunityCardProps) {
  const [flipped, setFlipped] = useState(false);
  const reduce = useReducedMotion();

  return (
    <div className="group h-[300px] w-full [perspective:1400px]">
      <motion.div
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        aria-label={flipped ? `Show summary for ${opportunity.title}` : `Show details for ${opportunity.title}`}
        onClick={() => setFlipped((f) => !f)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setFlipped((f) => !f);
          }
        }}
        className="relative h-full w-full cursor-pointer rounded-xl [transform-style:preserve-3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: reduce ? 0 : 0.5, ease: EASE_OUT }}
      >
        {/* Front */}
        <div className="absolute inset-0 flex flex-col overflow-hidden rounded-xl bg-card shadow-xs ring-1 ring-border [backface-visibility:hidden] transition-shadow group-hover:shadow-sm">
          <div className="relative shrink-0" style={{ height: "25%", backgroundColor: opportunity.color }}>
            {opportunity.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={opportunity.imageUrl} alt="" className="h-full w-full object-cover" />
            ) : null}
            <span
              aria-hidden
              className="absolute right-2 top-2 flex size-6 items-center justify-center rounded-full bg-background/85 text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100"
            >
              <RotateCw className="size-3 transition-transform duration-300 group-hover:rotate-180" />
            </span>
          </div>
          <div className="flex flex-1 flex-col gap-1.5 p-4">
            <h3 className="line-clamp-2 text-sm font-medium leading-snug tracking-tight text-foreground">
              {opportunity.title}
            </h3>
            <p className="text-xs text-muted-foreground">
              {formatOpportunityWhen(opportunity.startsAt, opportunity.endsAt)}
            </p>
            <p className="truncate text-xs text-muted-foreground">{opportunity.location}</p>
            <div className="mt-auto flex items-end justify-between gap-2 pt-2">
              <SpotsBadge opportunity={opportunity} />
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                {formatHours(opportunity.hoursValue)}
              </span>
            </div>
          </div>
        </div>

        {/* Back */}
        <div
          className="absolute inset-0 flex flex-col overflow-hidden rounded-xl bg-card p-4 shadow-xs ring-1 ring-border [backface-visibility:hidden] [transform:rotateY(180deg)]"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => setFlipped(false)}
            className="mb-2 flex items-center gap-1 self-start text-[11px] text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3" /> Back
          </button>
          <h3 className="text-sm font-medium leading-snug tracking-tight text-foreground">{opportunity.title}</h3>
          <div className="mt-2 flex-1 overflow-y-auto pr-1">
            <p className="text-xs leading-relaxed text-muted-foreground">{opportunity.description}</p>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <SpotsBadge opportunity={opportunity} />
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
              {formatHours(opportunity.hoursValue)} credit
            </span>
          </div>
          <div className="mt-3">
            <SignupButton
              opportunityId={opportunity.id}
              opportunityTitle={opportunity.title}
              status={opportunity.status}
              startsAt={opportunity.startsAt}
              spotsLeft={opportunity.spotsLeft}
              waitlistCount={opportunity.waitlistCount}
              hasSession={hasSession}
              existingSignup={existingSignup}
              returnTo={returnTo}
              className="w-full"
            />
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/**
 * The condensed row used by the list view of the board. No flip: at this
 * density a details affordance would be noise, so the whole row is a link to
 * the full page instead.
 */
export function OpportunityRowCard({
  opportunity,
  existingSignup,
  className,
}: {
  opportunity: OpportunityWithCounts;
  existingSignup: ResolvedSignup | null;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-3 rounded-lg bg-card px-3 py-2.5 ring-1 ring-border transition-colors hover:bg-muted/50", className)}>
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: opportunity.color }} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{opportunity.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {formatOpportunityWhen(opportunity.startsAt, opportunity.endsAt)} · {opportunity.location}
        </p>
      </div>
      {existingSignup ? (
        <span className="shrink-0 rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground">
          {existingSignup.slot === "waitlist" ? `Waitlist #${existingSignup.position}` : "You're in"}
        </span>
      ) : null}
      <span className="hidden shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground sm:inline">
        {formatHours(opportunity.hoursValue)}
      </span>
      <SpotsBadge opportunity={opportunity} compact />
    </div>
  );
}
