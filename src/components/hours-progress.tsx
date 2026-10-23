import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { formatHoursNumber } from "@/components/cards/bonus-badge";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { hoursProgress } from "@/lib/my-hours";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

const SIZE = 112;
const STROKE = 8;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * A student's hours against the goal as a ring. Children render as lines
 * beneath it (streak, grade forecast, pace) so follow-ups only add a line.
 */
export function HoursProgress({ total, goal, children }: { total: number; goal: number; children?: ReactNode }) {
  const { pct, remaining, label } = hoursProgress(total, goal);
  return (
    <section aria-label="Your hours" className="flex flex-col gap-4">
      <div className="flex items-center gap-5">
        <div
          role="progressbar"
          aria-label="Progress toward the hours goal"
          aria-valuemin={0}
          aria-valuemax={goal}
          aria-valuenow={Math.min(total, goal)}
          aria-valuetext={label}
          className="relative shrink-0"
          style={{ width: SIZE, height: SIZE }}
        >
          <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="-rotate-90" aria-hidden="true">
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" strokeWidth={STROKE} className="stroke-border" />
            <circle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={RADIUS}
              fill="none"
              strokeWidth={STROKE}
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - pct / 100)}
              className="stroke-primary transition-[stroke-dashoffset] duration-300"
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-4xl font-light tracking-tight text-foreground">
            {formatHoursNumber(total)}
          </span>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-lg text-foreground">of {goal} hours</p>
          <p className="text-sm text-muted-foreground">{remaining === 0 ? "goal met" : `${formatHoursNumber(remaining)} to go`}</p>
          <Link href="/me" className="label hit focus-ring transition-ui text-muted-foreground hover:text-foreground">
            My Hours &rarr;
          </Link>
        </div>
      </div>
      {total === 0 ? (
        <Link href="#board" className="hit focus-ring transition-ui text-sm text-primary underline underline-offset-2 hover:no-underline">
          Find your first shift
        </Link>
      ) : null}
      {children ? <div data-slot="hours-progress-lines" className="flex flex-col gap-1 text-sm text-muted-foreground">{children}</div> : null}
    </section>
  );
}

type UpcomingSignup = ResolvedSignup & { opportunity: Opportunity };

/** The soonest signup that has not started yet, or null. */
export function nextShiftOf(signups: UpcomingSignup[], now: number): UpcomingSignup | null {
  const upcoming = signups
    .filter((s) => new Date(s.opportunity.startsAt).getTime() >= now)
    .sort((a, b) => a.opportunity.startsAt.localeCompare(b.opportunity.startsAt));
  return upcoming[0] ?? null;
}

/** One tappable row: the next shift with its status chip. */
export function NextShift({ signup }: { signup: UpcomingSignup }) {
  const { opportunity: o } = signup;
  return (
    <Link
      href={`/o/${o.id}`}
      className="focus-ring transition-ui flex min-h-14 items-center justify-between gap-3 border-y border-border py-3"
    >
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-foreground">{o.title}</span>
        <span className="block text-xs text-muted-foreground">{formatOpportunityWhen(o.startsAt, o.endsAt)}</span>
      </span>
      <Badge variant={signup.slot === "waitlist" ? "warn" : "success"}>
        {signup.slot === "waitlist" ? `Waitlist #${signup.position}` : "Confirmed"}
      </Badge>
    </Link>
  );
}
