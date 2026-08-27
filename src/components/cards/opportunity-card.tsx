"use client";

import { useState } from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { ArrowLeft, ArrowUpRight, Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SignupButton } from "@/components/cards/signup-button";
import { formatOpportunityWhen, spotsLabel } from "@/components/cards/opportunity-format";
import { EASE_OUT } from "@/lib/ease";
import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";

export interface OpportunityCardProps {
  opportunity: OpportunityWithCounts;
  hasSession: boolean;
  existingSignup: ResolvedSignup | null;
  returnTo: string;
}

/**
 * Canvas-dashboard-style opportunity card. Tapping it does a 3D flip in
 * place: the front shows the at-a-glance summary, the back shows the full
 * write-up and the Sign Up / Join Waitlist control.
 */
export function OpportunityCard({ opportunity, hasSession, existingSignup, returnTo }: OpportunityCardProps) {
  const [flipped, setFlipped] = useState(false);
  const reduce = useReducedMotion();

  return (
    <div className="h-[300px] w-full [perspective:1400px]">
      <motion.div
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        aria-label={flipped ? "Show summary" : `Show details for ${opportunity.title}`}
        onClick={() => setFlipped((f) => !f)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setFlipped((f) => !f);
          }
        }}
        className="relative h-full w-full cursor-pointer [transform-style:preserve-3d] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded-[11px]"
        animate={{ rotateY: flipped ? 180 : 0 }}
        transition={{ duration: reduce ? 0 : 0.5, ease: EASE_OUT }}
      >
        {/* Front */}
        <div className="absolute inset-0 flex flex-col overflow-hidden rounded-[11px] border border-border bg-card shadow-xs [backface-visibility:hidden]">
          <div className="relative shrink-0" style={{ height: "25%", backgroundColor: opportunity.color }}>
            {opportunity.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={opportunity.imageUrl} alt="" className="h-full w-full object-cover" />
            ) : null}
          </div>
          <div className="flex flex-1 flex-col gap-2 p-4">
            <h3 className="line-clamp-2 text-sm font-medium leading-snug text-foreground">
              {opportunity.title}
            </h3>
            <p className="text-xs text-muted-foreground">
              {formatOpportunityWhen(opportunity.startsAt, opportunity.endsAt)}
            </p>
            <p className="text-xs text-muted-foreground">{opportunity.location}</p>
            <div className="mt-auto flex items-center justify-between gap-2 pt-2">
              <Badge variant={opportunity.spotsLeft > 0 ? "outline" : "secondary"}>
                {spotsLabel(opportunity)}
              </Badge>
              <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Info className="size-3" /> Tap for details
              </span>
            </div>
          </div>
        </div>

        {/* Back */}
        <div
          className="absolute inset-0 flex flex-col overflow-hidden rounded-[11px] border border-border bg-card p-4 shadow-xs [backface-visibility:hidden] [transform:rotateY(180deg)]"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="mb-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setFlipped(false)}
              className="flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              <ArrowLeft className="size-3" /> Back
            </button>
            <Link
              href={`/o/${opportunity.id}`}
              className="flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
            >
              Full page <ArrowUpRight className="size-3" />
            </Link>
          </div>
          <h3 className="text-sm font-medium leading-snug text-foreground">{opportunity.title}</h3>
          <div className="mt-2 flex-1 overflow-y-auto pr-1">
            <p className="text-xs leading-relaxed text-muted-foreground">{opportunity.description}</p>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Badge variant="ghost">{opportunity.hoursValue}h</Badge>
            <Badge variant={opportunity.spotsLeft > 0 ? "outline" : "secondary"}>
              {spotsLabel(opportunity)}
            </Badge>
          </div>
          <p className="mt-1 text-[11px] text-muted-foreground">Credited after Mr. Pham marks attendance.</p>
          <div className="mt-3">
            <SignupButton
              opportunityId={opportunity.id}
              opportunityTitle={opportunity.title}
              status={opportunity.status}
              spotsLeft={opportunity.spotsLeft}
              hasSession={hasSession}
              existingSignup={existingSignup}
              returnTo={returnTo}
              startsAt={opportunity.startsAt}
              endsAt={opportunity.endsAt}
              location={opportunity.location}
              hoursValue={opportunity.hoursValue}
              className="w-full"
            />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
