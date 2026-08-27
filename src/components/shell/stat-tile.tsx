import Link from "next/link";
import { cn } from "@/lib/utils";

/**
 * A single number with its label. Not a chart: when the data's job is to carry
 * one headline figure, a stat tile reads faster than any plot of it would.
 *
 * `href` makes the whole tile a target — the brief was explicit that clicking
 * "students with hours" has to go somewhere, not just sit there being a number.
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
          "mt-1.5 text-2xl font-semibold tracking-tight tabular-nums",
          tone === "warn" ? "text-[#b45309]" : tone === "good" ? "text-[#15803d]" : "text-foreground",
        )}
      >
        {value}
      </p>
      {sub ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p> : null}
    </>
  );

  const base = cn(
    "block rounded-xl bg-card p-3.5 ring-1 ring-border transition-colors",
    href && "hover:bg-muted/60 hover:ring-foreground/20",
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
