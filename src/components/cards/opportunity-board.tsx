"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { OpportunityCard } from "@/components/cards/opportunity-card";
import { EventCard } from "@/components/cards/event-card";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { categoriesOf, type OpportunityBuckets } from "@/lib/opportunity-buckets";
import { cn } from "@/lib/utils";
import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";

const ALL = "All";

export interface OpportunityBoardProps {
  buckets: OpportunityBuckets;
  hasSession: boolean;
  /** opportunityId -> the signed-in student's own signup. */
  mySignups: Record<string, ResolvedSignup>;
  /** eventId -> parent event name, supplied only for events that actually have
   *  several shifts on the board. Absent for every single-shift event, which
   *  is most of them — see the comment on groupByEvent. */
  eventNames?: Record<string, string>;
}

/** What one grid cell holds: either a lone shift (the common case, rendered
 *  exactly as it always was) or an event that has several dates on the board
 *  right now, folded into one card.
 *
 *  Most events have exactly one shift — every backfilled legacy event does —
 *  so the grouping is a no-op for them by construction: an eventId that
 *  appears once produces a plain shift cell and never touches EventCard. */
type BoardCell =
  | { kind: "shift"; opportunity: OpportunityWithCounts }
  | { kind: "event"; eventId: string; shifts: OpportunityWithCounts[] };

function groupByEvent(items: OpportunityWithCounts[]): BoardCell[] {
  const counts = new Map<string, number>();
  for (const o of items) counts.set(o.eventId, (counts.get(o.eventId) ?? 0) + 1);
  if (![...counts.values()].some((n) => n > 1)) {
    return items.map((o) => ({ kind: "shift", opportunity: o }) as const);
  }
  const cells: BoardCell[] = [];
  const done = new Set<string>();
  for (const o of items) {
    if ((counts.get(o.eventId) ?? 0) < 2) {
      cells.push({ kind: "shift", opportunity: o });
      continue;
    }
    // The group lands where its earliest shift would have — `items` is already
    // sorted by start time, so the board's date order is preserved.
    if (done.has(o.eventId)) continue;
    done.add(o.eventId);
    cells.push({ kind: "event", eventId: o.eventId, shifts: items.filter((x) => x.eventId === o.eventId) });
  }
  return cells;
}

/**
 * The student board. Category tabs across the top, the active feed under
 * them, and one corner disclosure holding everything that isn't actionable
 * today — full shifts, anything past the 7-day window, and finished events.
 */
export function OpportunityBoard({ buckets, hasSession, mySignups, eventNames }: OpportunityBoardProps) {
  const [tab, setTab] = useState(ALL);
  const tabs = useMemo(() => [ALL, ...categoriesOf(buckets.active)], [buckets.active]);

  const visible = tab === ALL ? buckets.active : buckets.active.filter((o) => o.category === tab);
  const cells = useMemo(() => groupByEvent(visible), [visible]);
  const archived = [
    { label: "Full — waitlist only", items: buckets.full },
    { label: "Closed", items: buckets.closed },
    { label: "Later", items: buckets.later },
    { label: "Past", items: buckets.past },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <nav className="-mb-px flex gap-1 overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={cn(
                "whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                t === tab
                  ? "border-primary text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t}
            </button>
          ))}
        </nav>
        {archived.length > 0 ? <ArchiveMenu groups={archived} /> : null}
      </div>

      {visible.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">Nothing open this week.</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cells.map((cell) =>
            cell.kind === "event" ? (
              <EventCard
                key={cell.eventId}
                eventId={cell.eventId}
                eventName={eventNames?.[cell.eventId] ?? cell.shifts[0].title}
                shifts={cell.shifts}
                mySignups={mySignups}
              />
            ) : (
              <OpportunityCard
                key={cell.opportunity.id}
                opportunity={cell.opportunity}
                hasSession={hasSession}
                existingSignup={mySignups[cell.opportunity.id] ?? null}
                returnTo="/"
              />
            ),
          )}
        </div>
      )}
    </div>
  );
}

function ArchiveMenu({ groups }: { groups: { label: string; items: OpportunityWithCounts[] }[] }) {
  const [open, setOpen] = useState(false);
  const count = groups.reduce((t, g) => t + g.items.length, 0);

  return (
    <div className="relative mb-1.5">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        Archive ({count})
        <ChevronDownIcon className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 max-h-80 w-80 overflow-y-auto rounded-xl border border-border bg-popover p-2 shadow-md">
          {groups.map((group) => (
            <div key={group.label} className="mb-2 last:mb-0">
              <p className="px-2 py-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                {group.label}
              </p>
              {group.items.map((o) => (
                <Link
                  key={o.id}
                  href={`/o/${o.id}`}
                  className="flex flex-col gap-0.5 rounded-md px-2 py-1.5 hover:bg-muted"
                >
                  <span className="text-sm text-foreground">{o.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatOpportunityWhen(o.startsAt, o.endsAt)}
                  </span>
                </Link>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
