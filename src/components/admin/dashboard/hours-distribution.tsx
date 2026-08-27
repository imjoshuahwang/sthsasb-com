import { cn } from "@/lib/utils";

export interface Bucket { label: string; count: number; href?: string }

/**
 * How many students sit in each hours band. The bands are ordinal (0h is
 * "worse" than 20h+), so the fill is one hue stepping light→dark across the
 * bands rather than a different colour per bar — the colour is carrying
 * magnitude, not identity.
 *
 * Every bar is direct-labelled with its count, so nobody has to measure a bar
 * against an axis to read the number.
 */
export function HoursDistribution({ buckets, title }: { buckets: Bucket[]; title: string }) {
  const max = buckets.reduce((m, b) => Math.max(m, b.count), 0) || 1;
  const total = buckets.reduce((sum, b) => sum + b.count, 0);

  return (
    <div className="rounded-xl bg-card p-4 ring-1 ring-border">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium tracking-tight text-foreground">{title}</h3>
        <p className="text-xs text-muted-foreground">{total} students</p>
      </div>
      <div className="mt-3 flex flex-col gap-1.5">
        {buckets.map((b, i) => {
          const pct = (b.count / max) * 100;
          const shade = ["bg-primary/20", "bg-primary/35", "bg-primary/50", "bg-primary/65", "bg-primary/80"][
            Math.min(i, 4)
          ];
          return (
            <div key={b.label} className="flex items-center gap-2.5">
              <span className="w-16 shrink-0 text-right font-mono text-[11px] text-muted-foreground">{b.label}</span>
              <div className="h-4 min-w-0 flex-1 rounded-[3px] bg-muted/60">
                <div
                  className={cn("h-full rounded-[3px] transition-[width] duration-500", shade)}
                  style={{ width: `${Math.max(b.count > 0 ? 2 : 0, pct)}%` }}
                />
              </div>
              <span className="w-6 shrink-0 text-right font-mono text-xs tabular-nums text-foreground">{b.count}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
