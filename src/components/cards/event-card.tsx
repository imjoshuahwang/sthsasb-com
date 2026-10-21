import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatShiftDayTime, spotsLabel } from "@/components/cards/opportunity-format";
import { bonusLabel } from "@/components/cards/bonus-badge";
import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";

export interface EventCardProps {
  /** The parent event id — also the anchor a shift page links back to. */
  eventId: string;
  eventName: string;
  /** Every shift of this event that is on the board right now, in date order.
   *  Only rendered for 2+; a one-shift event stays an OpportunityRow. */
  shifts: OpportunityWithCounts[];
  /** opportunityId -> the signed-in student's own signup. Never anyone else's. */
  mySignups: Record<string, ResolvedSignup>;
}

/**
 * One hairline row group for an event that runs on several dates, so the board
 * reads as "Homecoming setup, four dates" instead of four unrelated rows.
 *
 * Deliberately has NO signup control of its own. Every date is a link to its
 * own shift page, which is the only place a signup can be made, so nothing
 * here can join a student to a whole series.
 */
export function EventCard({ eventId, eventName, shifts, mySignups }: EventCardProps) {
  const bonus = Math.max(...shifts.map((s) => s.bonusHours ?? 0));
  const VISIBLE_DATES = 3;
  const shown = shifts.length > VISIBLE_DATES ? shifts.slice(0, VISIBLE_DATES) : shifts;

  return (
    <li id={`event-${eventId}`} className="scroll-mt-24 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-medium leading-snug text-foreground">{eventName}</h3>
        <span className="label shrink-0 text-muted-foreground">{shifts.length} dates</span>
      </div>
      <p className="mt-0.5 text-sm text-muted-foreground">
        {bonus > 0 ? `${bonusLabel(bonus)} on some dates` : "Pick one date. You sign up per date."}
      </p>
      <ul className="mt-2 divide-y divide-border border-t border-border">
        {shown.map((s) => {
          const mine = mySignups[s.id] ?? null;
          return (
            <li key={s.id}>
              <Link
                href={`/o/${s.id}`}
                className="focus-ring transition-ui flex items-center gap-3 py-2 hover:text-primary"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">
                    {formatShiftDayTime(s.startsAt)}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">
                    {mine
                      ? mine.slot === "waitlist"
                        ? `Waitlist #${mine.position}`
                        : "You're confirmed"
                      : spotsLabel(s)}
                  </span>
                </span>
                {s.bonusHours > 0 ? (
                  <span className="shrink-0 text-sm text-muted-foreground">+{s.bonusHours} bonus</span>
                ) : null}
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          );
        })}
        {shifts.length > shown.length ? (
          <li>
            <Link
              href={`/o/${shifts[0].id}`}
              className="focus-ring flex items-center gap-1 py-2 text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline"
            >
              See all {shifts.length} dates
              <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
            </Link>
          </li>
        ) : null}
      </ul>
    </li>
  );
}
