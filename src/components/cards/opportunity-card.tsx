"use client";

import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { SignupButton } from "@/components/cards/signup-button";
import { formatOpportunityWhen, spotsLabel } from "@/components/cards/opportunity-format";
import { BonusBadge } from "@/components/cards/bonus-badge";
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

  return (
    <div className="h-[210px] w-full [perspective:1400px]">
      <div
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
        className="relative h-full w-full cursor-pointer rounded-xl [transform-style:preserve-3d] transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:duration-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        style={{ transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)" }}
      >
        {/* Front */}
        <div
          aria-hidden={flipped}
          inert={flipped ? true : undefined}
          className="absolute inset-0 flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs [backface-visibility:hidden]"
        >
          <div className="relative shrink-0" style={{ height: "25%", backgroundColor: opportunity.color }}>
            {opportunity.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={opportunity.imageUrl}
                alt=""
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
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
            <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1 pt-2">
              <Badge className="t-number-in" variant={opportunity.spotsLeft > 0 ? "outline" : "secondary"}>
                {spotsLabel(opportunity)}
              </Badge>
              <Badge variant="ghost" className="ml-auto">
                {opportunity.hoursValue}h
              </Badge>
              {/* Additive, and silent at 0 — see BonusBadge. */}
              <BonusBadge bonusHours={opportunity.bonusHours} />
            </div>
          </div>
        </div>

        {/* Back */}
        <div
          aria-hidden={!flipped}
          inert={!flipped ? true : undefined}
          className="absolute inset-0 flex flex-col overflow-hidden rounded-xl border border-border bg-card p-4 shadow-xs [backface-visibility:hidden] [transform:rotateY(180deg)]"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFlipped(false);
            }}
            className="mb-2 flex items-center gap-1 self-start text-[11px] text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3" /> Back
          </button>
          <h3 className="text-sm font-medium leading-snug text-foreground">{opportunity.title}</h3>
          <div className="mt-2 flex-1 overflow-y-auto pr-1">
            <p className="text-xs leading-relaxed text-muted-foreground">{opportunity.description}</p>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge variant="ghost">{opportunity.hoursValue}h credit</Badge>
            <Badge variant={opportunity.spotsLeft > 0 ? "outline" : "secondary"}>
              {spotsLabel(opportunity)}
            </Badge>
            <BonusBadge bonusHours={opportunity.bonusHours} />
          </div>
          <div className="mt-3" onClick={(e) => e.stopPropagation()}>
            <SignupButton
              opportunityId={opportunity.id}
              opportunityTitle={opportunity.title}
              status={opportunity.status}
              spotsLeft={opportunity.spotsLeft}
              hoursValue={opportunity.hoursValue}
              bonusHours={opportunity.bonusHours}
              hasSession={hasSession}
              existingSignup={existingSignup}
              returnTo={returnTo}
              className="w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
