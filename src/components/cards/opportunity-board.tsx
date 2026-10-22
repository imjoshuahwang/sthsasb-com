"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shell/empty-state";
import { OpportunityRow } from "@/components/cards/opportunity-row";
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

/** What one list item holds: either a lone shift (the common case) or an
 *  event that has several dates on the board right now, folded into one group.
 *
 *  Most events have exactly one shift — every backfilled legacy event does —
 *  so the grouping is a no-op for them by construction: an eventId that
 *  appears once produces a plain shift cell and never touches EventCard. */
type BoardCell =
  | { kind: "shift"; opportunity: OpportunityWithCounts }
  | { kind: "event"; eventId: string; shifts: OpportunityWithCounts[] };

export function groupByEvent(items: OpportunityWithCounts[]): BoardCell[] {
  // Build each event's shifts once. The previous implementation filtered the
  // full board again for every multi-date event, which made opening a category
  // quadratic as the number of shifts grew.
  const shiftsByEvent = new Map<string, OpportunityWithCounts[]>();
  for (const opportunity of items) {
    const shifts = shiftsByEvent.get(opportunity.eventId);
    if (shifts) shifts.push(opportunity);
    else shiftsByEvent.set(opportunity.eventId, [opportunity]);
  }

  const cells: BoardCell[] = [];
  const renderedEvents = new Set<string>();
  for (const opportunity of items) {
    const shifts = shiftsByEvent.get(opportunity.eventId)!;
    if (shifts.length === 1) {
      cells.push({ kind: "shift", opportunity });
      continue;
    }
    // The group lands where its earliest shift would have — `items` is already
    // sorted by start time, so the board's date order is preserved.
    if (renderedEvents.has(opportunity.eventId)) continue;
    renderedEvents.add(opportunity.eventId);
    cells.push({ kind: "event", eventId: opportunity.eventId, shifts });
  }
  return cells;
}

/**
 * The student board. Category tabs across the top, the active feed as a
 * hairline list under them, and one corner disclosure holding everything that
 * isn't actionable today: full shifts, anything past the 7-day window, and
 * finished events.
 */
export function OpportunityBoard({ buckets, hasSession, mySignups, eventNames }: OpportunityBoardProps) {
  const [tab, setTab] = useState(ALL);
  // Full shifts stay in the feed (with a waitlist button) instead of hiding.
  const feed = useMemo(
    () => [...buckets.active, ...buckets.full].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [buckets.active, buckets.full],
  );
  const tabs = useMemo(() => [ALL, ...categoriesOf(feed)], [feed]);
  const visible = useMemo(
    () => (tab === ALL ? feed : feed.filter((o) => o.category === tab)),
    [feed, tab],
  );
  const cells = useMemo(() => groupByEvent(visible), [visible]);
  const archived = [
    { label: "Closed", items: buckets.closed },
    { label: "Later", items: buckets.later },
    { label: "Past", items: buckets.past },
  ].filter((g) => g.items.length > 0);

  // Arrow keys move between tabs (roving tabindex), as a tablist should.
  const onTabKeys = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    setTab(next);
    const buttons = e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
    buttons[tabs.indexOf(next)]?.focus();
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <div role="tablist" aria-label="Categories" onKeyDown={onTabKeys} className="-mb-px flex gap-5 overflow-x-auto">
          {tabs.map((t, i) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`board-tab-${i}`}
              aria-selected={t === tab}
              aria-controls="board-panel"
              tabIndex={t === tab ? 0 : -1}
              onClick={() => setTab(t)}
              className={cn(
                "label hit focus-ring transition-ui whitespace-nowrap border-b py-3",
                t === tab
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t}
            </button>
          ))}
        </div>
        {archived.length > 0 ? <ArchiveMenu groups={archived} /> : null}
      </div>

      <div role="tabpanel" id="board-panel" aria-labelledby={`board-tab-${tabs.indexOf(tab)}`}>
        {visible.length === 0 ? (
          <EmptyState title="Nothing open this week" hint="Check another tab, or come back soon for new shifts." />
        ) : (
          <ul className="divide-y divide-border">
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
                <OpportunityRow
                  key={cell.opportunity.id}
                  opportunity={cell.opportunity}
                  hasSession={hasSession}
                  existingSignup={mySignups[cell.opportunity.id] ?? null}
                  returnTo="/"
                />
              ),
            )}
          </ul>
        )}
      </div>
    </div>
  );
}

function ArchiveMenu({ groups }: { groups: { label: string; items: OpportunityWithCounts[] }[] }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const count = groups.reduce((t, g) => t + g.items.length, 0);

  // Escape closes the disclosure and hands focus back to its trigger.
  useEffect(() => {
    if (!open) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [open]);

  return (
    <div className="relative">
      <button
        ref={trigger}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="label hit focus-ring transition-ui flex items-center gap-1 text-muted-foreground hover:text-foreground"
      >
        Archive ({count})
        <ChevronDownIcon aria-hidden="true" className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 max-h-80 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto border border-border bg-popover p-3">
          {groups.map((group) => (
            <div key={group.label} className="mb-3 last:mb-0">
              <p className="label py-1 text-muted-foreground">{group.label}</p>
              <ul className="divide-y divide-border border-t border-border">
                {group.items.map((o) => (
                  <li key={o.id}>
                    <Link href={`/o/${o.id}`} className="focus-ring flex flex-col gap-0.5 py-2 hover:text-primary">
                      <span className="text-sm text-foreground">{o.title}</span>
                      <span className="text-sm text-muted-foreground">
                        {formatOpportunityWhen(o.startsAt, o.endsAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
