"use client";

import { OPPORTUNITY_COLORS } from "@/components/admin/opportunity-colors";
import { cn } from "@/lib/utils";

/**
 * Swatch grid.
 *
 * The selection ring is drawn on an outer wrapper and the filled dot is inset
 * inside it, with a background-coloured gap between the two. The previous
 * version put `ring-2 ring-foreground` directly on the coloured circle with a
 * `ring-offset`, and on the default swatch the offset ring visibly sat on top
 * of the fill — a dark halo bleeding into the colour. Separating the ring from
 * the fill makes the overlap structurally impossible rather than a matter of
 * picking the right offset.
 */
export function ColorSwatches({
  value,
  onChange,
  className,
}: {
  value: string;
  onChange: (color: string) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid w-fit grid-cols-6 gap-1.5", className)} role="radiogroup" aria-label="Card colour">
      {OPPORTUNITY_COLORS.map((c) => {
        const selected = value.toLowerCase() === c.toLowerCase();
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={c}
            title={c}
            onClick={() => onChange(c)}
            className={cn(
              "flex size-7 items-center justify-center rounded-full bg-background transition-shadow",
              selected ? "ring-2 ring-foreground" : "ring-1 ring-border hover:ring-foreground/30",
            )}
          >
            <span
              className={cn("rounded-full transition-all", selected ? "size-4" : "size-5")}
              style={{ backgroundColor: c }}
            />
          </button>
        );
      })}
    </div>
  );
}
