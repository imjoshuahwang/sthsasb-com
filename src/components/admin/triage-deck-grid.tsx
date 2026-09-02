"use client";

import { EmptyState } from "@/components/shell/empty-state";
import { cn } from "@/lib/utils";
import type { TriageKind } from "@/lib/types";

/**
 * Order + copy for the deck-selection grid. `description` is the one-line
 * blurb shown under the title on each tile — kept here (not derived) so it
 * reads like a human wrote it, not a kind name with punctuation added.
 */
export const KIND_META: Record<TriageKind, { label: string; description: string }> = {
  attendance: {
    label: "Attendance",
    description: "Confirm who actually showed up to a finished event.",
  },
  staffing: {
    label: "Staffing",
    description: "Events starting soon with nobody signed up yet.",
  },
  club_review: {
    label: "Club reviews",
    description: "New club filings waiting on approval.",
  },
  hours_request: {
    label: "Hours requests",
    description: "Self-reported hours waiting on a yes or no.",
  },
};

export const KIND_ORDER: TriageKind[] = ["attendance", "staffing", "club_review", "hours_request"];

// Columns follow the number of live kinds: a fixed 2-up grid left three decks
// sitting next to an empty half-cell.
const GRID_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
};

export function TriageDeckGrid({
  counts,
  onSelect,
}: {
  counts: Record<TriageKind, number>;
  onSelect: (kind: TriageKind) => void;
}) {
  const visible = KIND_ORDER.filter((k) => counts[k] > 0);

  return (
    <div className={cn("grid gap-3", GRID_COLS[visible.length] ?? "grid-cols-1")}>
      {visible.length === 0 ? (
        // Sized to the populated grid, not h-64 — clearing the last card
        // used to make the page grow ~130px. Entrance-only fade (see
        // triage-deck.tsx's cross-fade comment for why the AnimatePresence
        // exit half of this — the removed tile fading out instead of just
        // disappearing — was dropped along with framer-motion).
        <div key="empty" className="animate-in fade-in motion-reduce:duration-0 col-span-full duration-200">
          <EmptyState
            title="Queue clear"
            hint="Nothing is waiting on anyone. New attendance, staffing and club decisions show up here."
            className="py-12"
          />
        </div>
      ) : (
        visible.map((kind) => {
          const meta = KIND_META[kind];
          const count = counts[kind];
          return (
            <button
              key={kind}
              type="button"
              onClick={() => onSelect(kind)}
              className="animate-in fade-in zoom-in-95 motion-reduce:duration-0 flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-5 text-left shadow-xs transition-[color,background-color,border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-foreground/20 active:scale-[0.98] active:duration-75"
            >
              <div className="flex w-full items-start justify-between gap-2">
                <p className="text-base font-medium text-foreground">{meta.label}</p>
                <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                  {count}
                </span>
              </div>
              <p className="text-sm text-muted-foreground">{meta.description}</p>
            </button>
          );
        })
      )}
    </div>
  );
}
