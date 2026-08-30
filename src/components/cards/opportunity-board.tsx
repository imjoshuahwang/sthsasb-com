"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { LayoutGrid, List, Search } from "lucide-react";
import { OpportunityCard, OpportunityRowCard } from "@/components/cards/opportunity-card";
import { EmptyState } from "@/components/shell/empty-state";
import { bestScore } from "@/lib/search";
import { cn } from "@/lib/utils";
import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";

type Filter = "all" | "open" | "week" | "mine";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "open", label: "Has spots" },
  { id: "week", label: "Next 7 days" },
  { id: "mine", label: "I'm signed up" },
];

/**
 * The signup board. Two densities: cards, which flip for detail, and a
 * condensed list, which doesn't — at list density a "details" affordance on
 * every row is clutter, so the row links to the full page instead.
 */
export function OpportunityBoard({
  opportunities,
  mySignupIds,
  mySignups,
  hasSession,
}: {
  opportunities: OpportunityWithCounts[];
  mySignupIds: string[];
  mySignups: Record<string, ResolvedSignup>;
  hasSession: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [dense, setDense] = useState(false);
  const [query, setQuery] = useState("");
  const mine = useMemo(() => new Set(mySignupIds), [mySignupIds]);

  const shown = useMemo(() => {
    // eslint-disable-next-line react-hooks/purity -- clock read only decides "is this active/upcoming"; a stale read costs a re-render, never a wrong write
    const now = Date.now();
    const weekOut = now + 7 * 24 * 60 * 60 * 1000;
    return opportunities
      .filter((o) => o.status !== "closed" && o.status !== "archived" && o.status !== "draft" && new Date(o.endsAt).getTime() >= now)
      .filter((o) => {
        if (filter === "open" && o.spotsLeft <= 0) return false;
        if (filter === "week" && new Date(o.startsAt).getTime() > weekOut) return false;
        if (filter === "mine" && !mine.has(o.id)) return false;
        if (query.trim() && bestScore([o.title, o.location, o.description], query.trim()) < 0.5) return false;
        return true;
      });
  }, [opportunities, filter, mine, query]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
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

        <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-lg px-2 ring-1 ring-border focus-within:ring-2 focus-within:ring-foreground/70 sm:max-w-56">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name or place"
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>

        <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
          <button
            type="button"
            onClick={() => setDense(false)}
            aria-label="Card view"
            aria-pressed={!dense}
            className={cn("rounded-md p-1.5 transition-colors", !dense ? "bg-background text-foreground shadow-xs" : "text-muted-foreground")}
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setDense(true)}
            aria-label="List view"
            aria-pressed={dense}
            className={cn("rounded-md p-1.5 transition-colors", dense ? "bg-background text-foreground shadow-xs" : "text-muted-foreground")}
          >
            <List className="size-3.5" />
          </button>
        </div>
      </div>

      {shown.length === 0 ? (
        <EmptyState
          title={filter === "mine" ? "You're not signed up for anything yet." : "Nothing matches that filter."}
          hint={
            filter === "mine"
              ? "Switch to Everything and pick a shift — signing up is one tap."
              : "New shifts usually post on Sunday nights."
          }
        />
      ) : dense ? (
        <div className="flex flex-col gap-1.5">
          {shown.map((o) => (
            <Link key={o.id} href={`/o/${o.id}`} className="block">
              <OpportunityRowCard opportunity={o} existingSignup={mySignups[o.id] ?? null} />
            </Link>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {shown.map((o) => (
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
