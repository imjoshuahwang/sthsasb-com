"use client";

import { useMemo, useState } from "react";
import { format, formatDistanceStrict } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { FilterBar } from "@/components/ui/filter-bar";
import type { AuditEvent } from "@/lib/types";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { AuditBadge } from "@/components/admin/audit-badge";

// Kept in sync with AuditBadge's own derivation (action.split(".")[0]) so the
// filter strip and the badges always agree on what an entity type is called.
function entityTypeOf(action: string) {
  return action.split(".")[0] || "other";
}

export function auditTimeLabel(at: string, now = new Date()): { relative: string; exact: string } {
  const date = new Date(at);
  return {
    relative: formatDistanceStrict(date, now, { addSuffix: true }),
    exact: format(date, "MMM d, yyyy, h:mm:ss a zzz"),
  };
}

/** Entity-type filter plus a case-insensitive search over the words a reader
 *  actually sees: actor (name and email), action, entity and detail. */
export function filterAudit(
  events: AuditEvent[],
  filter: string,
  query: string,
  actorLabel: (actor: string) => string,
): AuditEvent[] {
  const q = query.trim().toLowerCase();
  return events.filter((e) => {
    if (filter !== "all" && entityTypeOf(e.action) !== filter) return false;
    if (!q) return true;
    return [actorLabel(e.actor), e.actor, e.action, e.entity, e.detail]
      .some((field) => String(field ?? "").toLowerCase().includes(q));
  });
}

// The page requests a hard-capped page of audit events (see AdminAuditPage);
// when we get back exactly that many rows there may be more we're not
// showing, so we surface it rather than let it look like a complete history.
const AUDIT_FETCH_CAP = 200;

/** Email -> full name, for the actors on THIS page only (see the audit page:
 *  it resolves them server-side). An actor missing from the map falls back to
 *  its email — a name we do not have is not a name to invent. */
export function AuditTable({
  events,
  actorNames = {},
}: {
  events: AuditEvent[];
  actorNames?: Record<string, string>;
}) {
  const [filter, setFilter] = useState<string>("all");
  const [query, setQuery] = useState("");

  function changeFilter(next: string) {
    if (next !== filter) setFilter(next);
  }

  const actorLabel = (actor: string) => actorNames[actor.trim().toLowerCase()] ?? actor;

  const entityTypes = useMemo(() => {
    const types = new Set<string>();
    for (const e of events) types.add(entityTypeOf(e.action));
    return Array.from(types).sort();
  }, [events]);

  const filtered = useMemo(
    () => filterAudit(events, filter, query, actorLabel),
    // actorLabel only reads actorNames
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, filter, query, actorNames],
  );

  // The export keeps the raw email as `actor` and adds the name beside it. A
  // CSV of an audit log is the copy someone reaches for when they need to know
  // exactly who did something, and two people can share a display name.
  const csvRows = filtered.map((e) => ({
    time: e.at,
    actor: e.actor,
    actorName: actorLabel(e.actor),
    action: e.action,
    entity: e.entity,
    detail: e.detail,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-medium text-foreground">Audit log</h2>
        <ExportCsvButton rows={csvRows} filename={`asb-audit-${todayStamp()}.csv`} />
      </div>

      <FilterBar>
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search actor, entity or detail"
          aria-label="Search the audit log"
          className="h-11 w-full sm:h-8 sm:w-72"
        />
        <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => changeFilter("all")}
          aria-pressed={filter === "all"}
          className={cn(
            "rounded-full px-2.5 py-1 text-xs font-medium capitalize transition-colors",
            filter === "all"
              ? "bg-foreground text-background"
              : "bg-muted text-muted-foreground hover:text-foreground",
          )}
        >
          All
        </button>
        {entityTypes.map((type) => (
          <button
            key={type}
            type="button"
              onClick={() => changeFilter(type)}
              aria-pressed={filter === type}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-medium capitalize transition-colors",
              filter === type
                ? "bg-foreground text-background"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            {type}
          </button>
        ))}
        </div>
      </FilterBar>

      <div key={filter} className="t-audit-swap t-m40-audit-filter flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs text-muted-foreground">
          <span>
            {filtered.length} {filtered.length === 1 ? "event" : "events"}
            {filter !== "all" ? ` (of ${events.length} total)` : ""}
          </span>
          {events.length >= AUDIT_FETCH_CAP && (
            <span>Showing the most recent {AUDIT_FETCH_CAP} events.</span>
          )}
        </div>

        <div className="max-w-full overflow-x-auto rounded-xl ring-1 ring-foreground/10">
          <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="min-w-56">Time</TableHead>
              <TableHead className="min-w-48">Actor</TableHead>
              <TableHead className="min-w-24">Type</TableHead>
              <TableHead className="min-w-28">Entity</TableHead>
              <TableHead>Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  {events.length === 0
                    ? "No activity has been recorded yet. Actions such as attendance and hours changes appear here."
                    : query.trim() ? `Nothing matches "${query.trim()}" in these ${events.length} loaded events.` : `No ${filter} activity in these ${events.length} loaded events.`}
                </TableCell>
              </TableRow>
            )}
            {filtered.map((e) => (
              <TableRow key={e.id} className="t-m40-audit-row">
                <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums" title={auditTimeLabel(e.at).relative}>
                  {auditTimeLabel(e.at).exact}
                </TableCell>
                {/* Name on screen, email on hover: readable by default, still
                    precise when precision is what you came here for. */}
                <TableCell className="text-muted-foreground" title={e.actor}>
                  {actorLabel(e.actor)}
                </TableCell>
                <TableCell>
                  <AuditBadge action={e.action} />
                </TableCell>
                <TableCell className="text-muted-foreground">{e.entity}</TableCell>
                <TableCell className="whitespace-normal">{e.detail}</TableCell>
              </TableRow>
            ))}
          </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
