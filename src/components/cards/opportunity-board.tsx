"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon } from "lucide-react";
import Link from "next/link";
import { OpportunityCard } from "@/components/cards/opportunity-card";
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
}

/**
 * The student board. Category tabs across the top, the active feed under
 * them, and one corner disclosure holding everything that isn't actionable
 * today — full shifts, anything past the 7-day window, and finished events.
 */
export function OpportunityBoard({ buckets, hasSession, mySignups }: OpportunityBoardProps) {
  const [tab, setTab] = useState(ALL);
  const tabs = useMemo(() => [ALL, ...categoriesOf(buckets.active)], [buckets.active]);

  const visible = tab === ALL ? buckets.active : buckets.active.filter((o) => o.category === tab);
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
          {visible.map((o) => (
            <OpportunityCard
              key={o.id}
              opportunity={o}
              hasSession={hasSession}
              existingSignup={mySignups[o.id] ?? null}
              returnTo="/"
            />
          ))}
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
