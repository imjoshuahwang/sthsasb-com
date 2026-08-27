import { Card, CardContent, CardHeader, CardDescription } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/**
 * One big number, one label. That's it — Pham is not a power user, so every
 * stat on the dashboard gets its own quiet card instead of a dense table.
 */
export function StatCard({
  label,
  value,
  sub,
  highlight,
}: {
  label: string;
  value: string | number;
  sub?: string;
  /** Pending password resets get this — the one number Pham must not miss. */
  highlight?: boolean;
}) {
  return (
    <Card
      className={cn(
        "gap-2",
        highlight && "ring-2 ring-destructive/30 bg-destructive/5",
      )}
    >
      <CardHeader className="pb-0">
        <CardDescription className={cn(highlight && "text-destructive/80 font-medium")}>
          {label}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <p
          className={cn(
            "text-4xl font-semibold tabular-nums leading-none text-foreground",
            highlight && "text-destructive",
          )}
        >
          {value}
        </p>
        {sub && <p className="mt-2 text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}
