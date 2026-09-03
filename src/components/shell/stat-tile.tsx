import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * A single number with its label. Not a chart: when the data's job is to
 * carry one headline figure, a stat tile reads faster than any plot of it
 * would.
 *
 * `href` makes the whole tile a target, for stat tiles that should jump
 * straight to the filtered view behind the number.
 */
export function StatTile({
  label,
  value,
  sub,
  href,
  tone = "default",
  className,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  tone?: "default" | "warn" | "good";
  className?: string;
}) {
  const body = (
    <>
      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p
        className={cn(
          "t-number-in mt-1.5 text-2xl font-semibold tracking-tight tabular-nums",
          // Raw hex has no dark variant and fails contrast on `--card` in dark
          // mode; these are the same pairs audit-badge.tsx already uses.
          tone === "warn"
            ? "text-amber-600 dark:text-amber-400"
            : tone === "good"
              ? "text-emerald-600 dark:text-emerald-400"
              : "text-foreground",
        )}
      >
        {value}
      </p>
      {sub ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p> : null}
    </>
  );

  const base = cn(
    // Border (not ring) + shadow-xs: matches every other card in the shell, so
    // a tile and its neighbours share one box size and one corner.
    "block rounded-xl border border-border bg-card p-3.5 shadow-xs transition-[border-color,box-shadow,transform] duration-150 ease-out",
    href && "hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm focus-visible:-translate-y-0.5 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
    className,
  );

  if (href) {
    return (
      <Link href={href} className={base}>
        {body}
      </Link>
    );
  }
  return <div className={base}>{body}</div>;
}
