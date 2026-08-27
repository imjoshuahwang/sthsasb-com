import { spotsBadge } from "@/components/cards/opportunity-format";
import { cn } from "@/lib/utils";
import type { OpportunityWithCounts } from "@/lib/types";

const TONE: Record<"open" | "tight" | "full" | "closed", string> = {
  // Status colors, reserved for state and never reused as decoration.
  open: "bg-[#f0fdf4] text-[#15803d] ring-[#bbf7d0]",
  tight: "bg-[#fffbeb] text-[#b45309] ring-[#fde68a]",
  full: "bg-muted text-muted-foreground ring-border",
  closed: "bg-muted text-muted-foreground ring-border",
};

/**
 * Capacity, in two pieces so neither can push the other out of its box: a
 * short pill that never exceeds ~9 characters, and the detail underneath where
 * there's a full line to use.
 */
export function SpotsBadge({
  opportunity,
  compact = false,
  className,
}: {
  opportunity: Pick<OpportunityWithCounts, "status" | "spotsLeft" | "capacity" | "waitlistCount">;
  compact?: boolean;
  className?: string;
}) {
  const { label, detail, tone } = spotsBadge(opportunity);
  return (
    <span className={cn("flex min-w-0 flex-col gap-0.5", className)} title={detail ? `${label} — ${detail}` : label}>
      <span
        className={cn(
          "inline-flex w-fit shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-4 ring-1 ring-inset",
          TONE[tone],
        )}
      >
        {label}
      </span>
      {detail && !compact ? (
        <span className="truncate text-[11px] leading-4 text-muted-foreground">{detail}</span>
      ) : null}
    </span>
  );
}
