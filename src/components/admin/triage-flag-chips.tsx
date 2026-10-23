import { Badge } from "@/components/ui/badge";
import type { TriageFlag } from "@/lib/types";

const LABEL: Record<TriageFlag, string> = {
  duplicate: "Duplicate",
  large: "Large",
  future_or_old: "Date",
  no_shift_match: "No shift",
};

/** Warn-only chips on an hours request card; nothing for a clean card. */
export function TriageFlagChips({ flags }: { flags?: TriageFlag[] }) {
  if (!flags?.length) return null;
  return (
    <div role="group" aria-label="Flags" className="flex flex-wrap gap-1.5">
      {flags.map((f) => (
        <Badge key={f} variant="warn">
          {LABEL[f]}
        </Badge>
      ))}
    </div>
  );
}
