"use client";

import { AnimatePresence, motion } from "motion/react";
import { EASE_OUT } from "@/lib/ease";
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
  // Kept as one child list (not an early `return` swap for the empty case)
  // so AnimatePresence sees the last tile's removal and the empty-state
  // message's arrival as one simultaneous transition — the tile gets to
  // play its exit animation instead of being yanked out by a parent-level
  // re-render.
  const visible = KIND_ORDER.filter((k) => counts[k] > 0);

  return (
    <div className={cn("grid gap-3", GRID_COLS[visible.length] ?? "grid-cols-1")}>
      <AnimatePresence mode="popLayout">
        {visible.length === 0 ? (
          <motion.div
            key="empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="col-span-full"
          >
            {/* Sized to the populated grid, not h-64 — clearing the last card
                used to make the page grow ~130px. */}
            <EmptyState
              title="Queue clear"
              hint="Nothing is waiting on anyone. New attendance, staffing and club decisions show up here."
              className="py-12"
            />
          </motion.div>
        ) : (
          visible.map((kind) => {
            const meta = KIND_META[kind];
            const count = counts[kind];
            return (
              <motion.button
                key={kind}
                layout
                type="button"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.22, ease: EASE_OUT } }}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                transition={{ duration: 0.24, ease: EASE_OUT }}
                onClick={() => onSelect(kind)}
                className="flex flex-col items-start gap-3 rounded-xl border border-border bg-card p-5 text-left shadow-xs transition-colors hover:border-foreground/20"
              >
                <div className="flex w-full items-start justify-between gap-2">
                  <p className="text-base font-medium text-foreground">{meta.label}</p>
                  <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                    {count}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">{meta.description}</p>
              </motion.button>
            );
          })
        )}
      </AnimatePresence>
    </div>
  );
}
