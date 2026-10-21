import { formatHoursNumber } from "@/components/cards/bonus-badge";
import { hoursProgress } from "@/lib/my-hours";

/** Big light total plus a hairline progressbar toward the semester goal. */
export function HoursProgress({ total, goal }: { total: number; goal: number }) {
  const { pct, label } = hoursProgress(total, goal);
  return (
    <div className="flex flex-col gap-4 border-b border-border pb-8">
      <p className="label text-muted-foreground">Hours earned</p>
      <p className="text-7xl font-light tracking-tight text-foreground sm:text-8xl">{formatHoursNumber(total)}</p>
      <div
        role="progressbar"
        aria-label="Progress toward the semester hours goal"
        aria-valuemin={0}
        aria-valuemax={goal}
        aria-valuenow={Math.min(total, goal)}
        aria-valuetext={label}
        className="h-0.5 w-full bg-border"
      >
        <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
