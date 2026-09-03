import { HistoryIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { HISTORICAL_HOURS_LABEL } from "@/lib/data/seed/labels";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/** Every render site for a HoursEntry (admin hours sheet, per-student admin
 *  panel, student's own "My Hours") uses this same pill so an hours row
 *  imported from the district's historical export never blends in with one
 *  earned live in the app — see HoursEntry.historical in src/lib/types.ts. */
export function HistoricalBadge() {
  return (
    <Tooltip>
      <TooltipTrigger aria-label={HISTORICAL_HOURS_LABEL}>
        <Badge
          variant="outline"
          className="t-badge-pop gap-1 border-amber-500/40 text-amber-700 dark:text-amber-400"
        >
          <HistoryIcon className="size-3" aria-hidden />
          Historical
        </Badge>
      </TooltipTrigger>
      <TooltipContent>{HISTORICAL_HOURS_LABEL}</TooltipContent>
    </Tooltip>
  );
}
