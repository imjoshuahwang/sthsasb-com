"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addWalkInAction, searchRosterAction } from "@/app/admin/signups/actions";
import type { RosterMatch } from "@/lib/data/api/walkins";

export const WALK_IN_MIN_QUERY = 3;
const DEBOUNCE_MS = 250;

/** What the toast says once a walk-in lands. */
export function walkInMessage(name: string, created: boolean, hours: number): string {
  return created ? `${name} added as a walk-in — +${hours}h.` : `${name} attended — +${hours}h.`;
}

/**
 * Check-in search over the whole roster: type 3+ letters, tap Add walk-in (or
 * press Enter for the top match). Refusals, like a full event, show inline.
 */
export function WalkInSearch({ opportunityId, hoursValue }: { opportunityId: string; hoursValue: number }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<RosterMatch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const latest = useRef(0);
  const term = query.trim();

  useEffect(() => {
    const run = ++latest.current;
    // Short queries clear through the timer so state is never set synchronously in the effect.
    const short = term.length < WALK_IN_MIN_QUERY;
    const timer = setTimeout(async () => {
      if (short) {
        setMatches([]);
        return;
      }
      const result = await searchRosterAction(term).catch(() => null);
      if (run !== latest.current) return;
      if (!result?.ok) {
        setMatches([]);
        setError(result ? result.error : "Something went wrong. Try again.");
        return;
      }
      setError(null);
      setMatches(result.data);
    }, short ? 0 : DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term]);

  async function add(match: RosterMatch) {
    if (busy) return;
    setBusy(match.email);
    setError(null);
    const result = await addWalkInAction(opportunityId, match.email).catch(() => null);
    setBusy(null);
    if (!result?.ok) {
      setError(result ? result.error : "Something went wrong. Try again.");
      return;
    }
    toast(walkInMessage(match.name, result.data.created, hoursValue));
    setQuery("");
    setMatches([]);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <Input
        type="search"
        aria-label="Search students to add a walk-in"
        placeholder="Name or student ID"
        autoComplete="off"
        className="h-11"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && matches[0] && term.length >= WALK_IN_MIN_QUERY) {
            e.preventDefault();
            void add(matches[0]);
          }
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {matches.length > 0 && (
        <ul
          className="divide-y divide-border overflow-hidden rounded-xl ring-1 ring-foreground/10"
          data-testid="walk-in-matches"
        >
          {matches.map((m) => (
            <li key={m.email} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{m.name}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {m.studentId}
                  {m.gradeLevel ? ` · Grade ${m.gradeLevel}` : ""}
                </p>
              </div>
              <Button
                variant="outline"
                className="min-h-11 shrink-0 px-3"
                disabled={busy !== null}
                aria-label={`Add walk-in ${m.name}`}
                onClick={() => void add(m)}
              >
                Add walk-in
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
