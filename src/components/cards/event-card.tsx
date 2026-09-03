"use client";

import Link from "next/link";
import { ChevronRight, Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatShiftDayTime, spotsLabel } from "@/components/cards/opportunity-format";
import { bonusLabel } from "@/components/cards/bonus-badge";
import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";

export interface EventCardProps {
  /** The parent event id — also the anchor a shift page links back to. */
  eventId: string;
  eventName: string;
  /** Every shift of this event that is on the board right now, in date order.
   *  Only rendered for 2+; a one-shift event stays an OpportunityCard. */
  shifts: OpportunityWithCounts[];
  /** opportunityId -> the signed-in student's own signup. Never anyone else's. */
  mySignups: Record<string, ResolvedSignup>;
}

/**
 * One card for an event that runs on several dates, so the board reads as
 * "Homecoming setup, four dates" instead of four unrelated cards.
 *
 * Deliberately has NO signup control of its own. Every date is a link to its
 * own shift page, which is the only place a signup can be made — so there is
 * no button anywhere that could join a student to a whole series. The
 * single-shift case never reaches this component and is unchanged.
 */
export function EventCard({ eventId, eventName, shifts, mySignups }: EventCardProps) {
  const first = shifts[0];
  const bonus = Math.max(...shifts.map((s) => s.bonusHours ?? 0));
  // A card is one grid row tall (210px, same as a shift card) and two date
  // rows is what fits at 375px. Any date beyond that gets an explicit link
  // rather than a clipped row nobody knows to scroll — the shift page it
  // opens lists every date of the event.
  const VISIBLE_DATES = 3;
  const shown = shifts.length > VISIBLE_DATES ? shifts.slice(0, VISIBLE_DATES) : shifts;

  return (
    <div
      id={`event-${eventId}`}
      className="flex h-[210px] w-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs scroll-mt-24"
    >
      {/* A thin band, not the 25% image header a single shift card gets: the
          dates are the content here, and they need the vertical room. */}
      <div className="h-2 w-full shrink-0" style={{ backgroundColor: first.color }} />

      <div className="flex min-h-0 flex-1 flex-col gap-1 p-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-sm font-medium leading-snug text-foreground">{eventName}</h3>
          <Badge variant="ghost" className="shrink-0">
            {shifts.length} dates
          </Badge>
        </div>
        <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
          {bonus > 0 ? (
            <>
              <Star aria-hidden="true" className="size-3 shrink-0 fill-amber-400 text-amber-500" />
              <span className="truncate text-amber-800 dark:text-amber-200">
                {bonusLabel(bonus)} on some dates
              </span>
            </>
          ) : (
            "Pick one date — you sign up per date."
          )}
        </p>

        <ul className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          {shown.map((s) => {
            const mine = mySignups[s.id] ?? null;
            return (
              <li key={s.id}>
                <Link
                  href={`/o/${s.id}`}
                  className="flex items-center gap-2 rounded-md px-2 py-1.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium text-foreground">
                      {formatShiftDayTime(s.startsAt)}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {mine
                        ? mine.slot === "waitlist"
                          ? `Waitlist #${mine.position}`
                          : "You're confirmed"
                        : spotsLabel(s)}
                    </span>
                  </span>
                  {s.bonusHours > 0 ? (
                    <span className="flex shrink-0 items-center gap-0.5 text-[11px] text-amber-800 dark:text-amber-200">
                      <Star aria-hidden="true" className="size-3 fill-amber-400 text-amber-500" />
                      +{s.bonusHours} bonus
                    </span>
                  ) : null}
                  <ChevronRight aria-hidden="true" className="t-learn-hover size-3.5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
          {shifts.length > shown.length ? (
            <li>
              <Link
                href={`/o/${shifts[0].id}`}
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-foreground underline underline-offset-2 transition-colors hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                See all {shifts.length} dates
                <ChevronRight aria-hidden="true" className="t-learn-hover size-3.5 shrink-0" />
              </Link>
            </li>
          ) : null}
        </ul>
      </div>
    </div>
  );
}
