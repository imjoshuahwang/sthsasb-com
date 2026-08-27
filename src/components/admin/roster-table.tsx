"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNowStrict } from "date-fns";
import { ArrowUpDown, MessageSquarePlus, Search, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shell/empty-state";
import { Button } from "@/components/ui/button";
import { createGroupAction } from "@/app/admin/ops-actions";
import { bestScore, describeFacets, parseQuery } from "@/lib/search";
import { cn } from "@/lib/utils";
import { useSlashFocus } from "@/lib/hooks/use-slash-focus";
import type { OfficerRole } from "@/lib/types";
import { STICKY_HEAD, TableScroller } from "@/components/admin/table-shell";

/** Three no-shows in a semester is a conversation, not a punishment — this is the line, not a big deal made of it. */
const NO_SHOW_FLAG = 3;

export interface RosterRow {
  email: string;
  name: string;
  grade: number;
  period: number | null;
  officerRole: OfficerRole | null;
  officerClass: number | null;
  clubs: string[];
  hours: number;
  signups: number;
  noShows: number;
  lastSignupAt: string | null;
}

type Filter = "all" | "zero" | "has" | "officers" | "p5" | "p6" | "stale" | "noshows";
type SortKey = "name" | "grade" | "hours" | "last" | "signups";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Everyone" },
  { id: "zero", label: "Zero hours" },
  { id: "has", label: "Has hours" },
  { id: "officers", label: "Officers" },
  { id: "p5", label: "5th period" },
  { id: "p6", label: "6th period" },
  { id: "stale", label: "Hasn't signed up" },
  { id: "noshows", label: "No-show pattern" },
];

const STALE_DAYS = 21;

/**
 * Roster search + filters.
 *
 * The search box takes sentences, not syntax: "seniors in 5th with no hours"
 * parses into grade 12 + period 5 + zero-hours, and whatever's left fuzzy-
 * matches the name. What it understood is echoed under the box in plain
 * language, so a wrong parse is visible instead of silently returning the
 * wrong set. All of it runs locally — no model, no latency, no rate limit.
 */
export function RosterTable({
  rows,
  initialFilter,
  initialQuery,
}: {
  rows: RosterRow[];
  initialFilter: string;
  initialQuery: string;
}) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>(
    (FILTERS.some((f) => f.id === initialFilter) ? initialFilter : "all") as Filter,
  );
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<SortKey>("name");
  const [desc, setDesc] = useState(false);
  const [pending, startTransition] = useTransition();
  const searchRef = useSlashFocus();

  const facets = useMemo(() => parseQuery(query), [query]);
// eslint-disable-next-line react-hooks/purity -- clock read only decides "is this past yet"; a stale read costs a re-render, never a wrong write
  const staleCutoff = Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000;

  const shown = useMemo(() => {
    const filtered = rows.filter((r) => {
      // Quick filters (the chips) and parsed facets (the sentence) stack.
      if (filter === "zero" && r.hours > 0) return false;
      if (filter === "has" && r.hours <= 0) return false;
      if (filter === "officers" && !r.officerRole) return false;
      if (filter === "p5" && r.period !== 5) return false;
      if (filter === "p6" && r.period !== 6) return false;
      if (filter === "stale" && r.lastSignupAt && new Date(r.lastSignupAt).getTime() >= staleCutoff) return false;
      if (filter === "noshows" && r.noShows < NO_SHOW_FLAG) return false;

      if (facets.grades.length && !facets.grades.includes(r.grade)) return false;
      if (facets.periods.length && (r.period === null || !facets.periods.includes(r.period))) return false;
      if (facets.officersOnly && !r.officerRole) return false;
      if (facets.zeroHoursOnly && r.hours > 0) return false;
      if (facets.hasHoursOnly && r.hours <= 0) return false;
      if (facets.clubs.length && !facets.clubs.some((c) => r.clubs.some((rc) => rc.toLowerCase().includes(c)))) return false;
      if (facets.inactiveForDays && r.lastSignupAt && new Date(r.lastSignupAt).getTime() >= staleCutoff) return false;
      if (facets.activeWithinDays) {
        // eslint-disable-next-line react-hooks/purity -- same clock-read allowance as staleCutoff above
        const cutoff = Date.now() - facets.activeWithinDays * 24 * 60 * 60 * 1000;
        if (!r.lastSignupAt || new Date(r.lastSignupAt).getTime() < cutoff) return false;
      }
      if (facets.text) {
        const score = bestScore([r.name, r.email, r.officerRole, ...r.clubs], facets.text);
        if (score < 0.45) return false;
      }
      return true;
    });

    const dir = desc ? -1 : 1;
    return [...filtered].sort((a, b) => {
      switch (sort) {
        case "grade": return dir * (a.grade - b.grade || a.name.localeCompare(b.name));
        case "hours": return dir * (a.hours - b.hours || a.name.localeCompare(b.name));
        case "signups": return dir * (a.signups - b.signups || a.name.localeCompare(b.name));
        case "last": return dir * ((a.lastSignupAt ?? "").localeCompare(b.lastSignupAt ?? "") || a.name.localeCompare(b.name));
        default: return dir * a.name.localeCompare(b.name);
      }
    });
  }, [rows, filter, facets, sort, desc, staleCutoff]);

  // "juniors with zero hours" is already exactly the group you'd want to
  // message — this turns the filter result straight into a thread instead of
  // a list of emails to copy into iMessage by hand.
  const filterLabel = FILTERS.find((f) => f.id === filter)?.label ?? "Everyone";
  const facetsDesc = describeFacets(facets);
  const groupName = [filterLabel !== "Everyone" ? filterLabel : null, facetsDesc !== "everyone" ? facetsDesc : null]
    .filter(Boolean)
    .join(" · ") || `All ${rows.length} students`;

  function messageThisGroup() {
    const emails = shown.map((r) => r.email);
    startTransition(async () => {
      const res = await createGroupAction(groupName, "committee", emails);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`Started a thread with ${emails.length} student${emails.length === 1 ? "" : "s"}.`);
      router.push(`/admin/messages?group=${res.data.id}`);
    });
  }

  function header(key: SortKey, label: string, className?: string) {
    const active = sort === key;
    return (
      <th className={cn("px-3 py-2 text-left font-medium", className)}>
        <button
          type="button"
          onClick={() => {
            if (active) setDesc((d) => !d);
            else { setSort(key); setDesc(key === "hours" || key === "signups"); }
          }}
          className={cn(
            "inline-flex items-center gap-1 transition-colors hover:text-foreground",
            active ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {label}
          <ArrowUpDown className={cn("size-3", active ? "opacity-100" : "opacity-30")} />
        </button>
      </th>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="print-controls flex flex-wrap items-center gap-2">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 ring-1 ring-border focus-within:ring-2 focus-within:ring-foreground/70 sm:max-w-md">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="seniors in 5th with no hours  /"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} className="shrink-0 text-xs text-muted-foreground hover:text-foreground">
              clear
            </button>
          )}
        </label>
        <div className="flex flex-wrap items-center gap-0.5 rounded-lg bg-muted p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                filter === f.id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {shown.length} of {rows.length} · reading your search as: <span className="text-foreground">{describeFacets(facets)}</span>
        </p>
        {shown.length > 0 && shown.length < rows.length && (
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={messageThisGroup} disabled={pending}>
            <MessageSquarePlus className="size-3.5" />
            Message these {shown.length}
          </Button>
        )}
      </div>

      {shown.length === 0 ? (
        <EmptyState title="Nobody matches that." hint="Try fewer words, or clear the filter chips — they stack with the search." />
      ) : (
        <>
          <div className="flex flex-col gap-2 sm:hidden">
            {shown.map((r) => (
              <Link
                key={r.email}
                href={`/admin/students/${encodeURIComponent(r.email)}`}
                className="rounded-xl bg-card p-3 ring-1 ring-border transition-colors hover:bg-muted/40"
              >
                <span className="block truncate text-sm font-medium text-foreground">{r.name}</span>
                <span className="block truncate font-mono text-[11px] text-muted-foreground">{r.email}</span>
                <span className="mt-2 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <span>Grade {r.grade}</span><span aria-hidden>·</span><span>{r.period ? `Period ${r.period}` : "No period"}</span>
                  {r.officerRole && <span className="truncate rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground">{r.officerRole}{r.officerClass ? ` ’${String(r.officerClass).slice(2)}` : ""}</span>}
                </span>
                <span className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className={cn("font-mono font-medium tabular-nums", r.hours === 0 ? "text-[#b45309]" : "text-foreground")}>{r.hours}h</span>
                  <span>{r.signups} signup{r.signups === 1 ? "" : "s"}</span>
                  <span className="ml-auto">{r.lastSignupAt ? `${formatDistanceToNowStrict(new Date(r.lastSignupAt))} ago` : "never"}</span>
                </span>
              </Link>
            ))}
          </div>
          <div className="hidden sm:block">
        <TableScroller>
          <table className={cn("w-full min-w-[860px] border-collapse text-sm", STICKY_HEAD)}>
            <thead>
              <tr className="text-xs">
                {header("name", "Student")}
                {header("grade", "Grade", "w-20")}
                <th className="w-24 px-3 py-2 text-left font-medium text-muted-foreground">Period</th>
                <th className="w-44 px-3 py-2 text-left font-medium text-muted-foreground">Officer</th>
                {header("hours", "Hours", "w-24")}
                {header("signups", "Signups", "w-24")}
                {header("last", "Last signup", "w-36")}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.email} className="border-t border-border transition-colors hover:bg-muted/40">
                  <td className="px-3 py-2">
                    <Link href={`/admin/students/${encodeURIComponent(r.email)}`} className="block min-w-0">
                      <span className="block truncate font-medium text-foreground hover:underline">{r.name}</span>
                      <span className="block truncate font-mono text-[11px] text-muted-foreground">{r.email}</span>
                    </Link>
                  </td>
                  <td className="px-3 py-2 tabular-nums text-muted-foreground">{r.grade}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.period ? `Period ${r.period}` : "—"}</td>
                  <td className="px-3 py-2">
                    {r.officerRole ? (
                      <span className="rounded-full bg-foreground/[0.06] px-2 py-0.5 text-[11px] font-medium text-foreground">
                        {r.officerRole}
                        {r.officerClass ? ` ’${String(r.officerClass).slice(2)}` : ""}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className={cn("px-3 py-2 font-mono tabular-nums", r.hours === 0 ? "text-[#b45309]" : "text-foreground")}>
                    {r.hours}h
                  </td>
                  <td className="px-3 py-2 font-mono tabular-nums text-muted-foreground">
                    {r.signups}
                    {r.noShows > 0 && (
                      <span className={cn("ml-1 inline-flex items-center gap-0.5", r.noShows >= NO_SHOW_FLAG ? "font-medium text-destructive" : "text-[#b45309]")}>
                        {r.noShows >= NO_SHOW_FLAG && <TriangleAlert className="size-3" />}
                        ({r.noShows} no-show{r.noShows === 1 ? "" : "s"})
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {r.lastSignupAt ? `${formatDistanceToNowStrict(new Date(r.lastSignupAt))} ago` : "never"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroller>
          </div>
        </>
      )}
    </div>
  );
}
