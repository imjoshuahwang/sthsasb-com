// The gold-star bonus treatment, in one place so the board, the shift page,
// the signup control and My Hours all say it the same way.
//
// bonusHours is ADDITIVE on top of hoursValue (see src/lib/types.ts:41): a 2h
// shift with 1h bonus pays 3h. Nothing here may render the bonus as a rate on
// its own, and nothing renders at all when bonusHours is 0 — every legacy
// shift is 0 and "+0 bonus hours" is noise on a card that has none.
//
// The star is decoration only: aria-hidden on the icon, meaning carried by the
// text beside it, so a colourblind or screen-reader student reads the same
// sentence. No "use client" — server pages and client cards both import this.

import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** 1 -> "1", 1.5 -> "1.5", 1.50 -> "1.5". Hours are money; don't print noise. */
export function formatHoursNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/** "+1 bonus hour" / "+1.5 bonus hours". */
export function bonusLabel(bonusHours: number): string {
  return `+${formatHoursNumber(bonusHours)} bonus ${bonusHours === 1 ? "hour" : "hours"}`;
}

/** The additive maths, spelled out: "2h base + 1h bonus = 3h total". */
export function bonusMathLabel(hoursValue: number, bonusHours: number): string {
  return `${formatHoursNumber(hoursValue)}h base + ${formatHoursNumber(bonusHours)}h bonus = ${formatHoursNumber(hoursValue + bonusHours)}h total`;
}

/** Both backends write this exact note on an attendance hours entry when the
 *  shift carried a bonus (mock.ts and supabase.ts agree on the string). It is
 *  the only place the split survives onto /me, since HoursEntry stores one
 *  total. Anything that doesn't match is shown as-is, never guessed at. */
const BONUS_NOTE = /^([\d.]+)h base \+ ([\d.]+)h bonus$/;

export function parseBonusNote(note: string | null | undefined): { base: number; bonus: number } | null {
  const m = note ? BONUS_NOTE.exec(note.trim()) : null;
  if (!m) return null;
  const base = Number(m[1]);
  const bonus = Number(m[2]);
  return Number.isFinite(base) && Number.isFinite(bonus) && bonus > 0 ? { base, bonus } : null;
}

/** Compact chip for card badge rows and table cells. Renders nothing at 0. */
export function BonusBadge({ bonusHours, className }: { bonusHours: number; className?: string }) {
  if (!(bonusHours > 0)) return null;
  return (
    <Badge
      variant="outline"
      className={cn(
        "t-badge-pop border-amber-500/50 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200",
        className,
      )}
    >
      <Star aria-hidden="true" className="fill-amber-400 text-amber-500" />
      {bonusLabel(bonusHours)}
    </Badge>
  );
}

/** The fuller sentence, for the signup control and the shift page: the star,
 *  the bonus, and the base it is added to — never the bonus alone. */
export function BonusNote({
  hoursValue,
  bonusHours,
  className,
}: {
  hoursValue: number;
  bonusHours: number;
  className?: string;
}) {
  if (!(bonusHours > 0)) return null;
  return (
    <p
      className={cn(
        "flex items-start gap-1.5 text-xs leading-relaxed text-amber-800 dark:text-amber-200",
        className,
      )}
    >
      <Star aria-hidden="true" className="mt-px size-3.5 shrink-0 fill-amber-400 text-amber-500" />
      <span className="min-w-0">
        <span className="font-medium">{bonusLabel(bonusHours)}</span> for this date —{" "}
        {bonusMathLabel(hoursValue, bonusHours)} when your attendance is confirmed.
      </span>
    </p>
  );
}
