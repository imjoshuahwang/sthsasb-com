import Link from "next/link";
import { formatHoursNumber } from "@/components/cards/bonus-badge";

/** One hairline line for a signed-in student: hours so far, link to My Hours. */
export function HoursStrip({ total, goal }: { total: number; goal: number }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-y border-border py-3">
      <p className="text-sm text-foreground">
        <span className="label mr-3 text-muted-foreground">Your hours</span>
        {formatHoursNumber(total)} of {goal}
      </p>
      <Link href="/me" className="label hit focus-ring transition-ui text-muted-foreground hover:text-foreground">
        My Hours &rarr;
      </Link>
    </div>
  );
}
