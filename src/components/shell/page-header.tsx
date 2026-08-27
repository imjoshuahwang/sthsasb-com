import { cn } from "@/lib/utils";

/**
 * Every screen opens the same way: a tight title, one line of orientation, and
 * the actions for this screen on the right. Consistency here is what lets
 * someone learn the site once instead of per page.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  className,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** Wide page frame. The admin surfaces asked to be big, so they get the full window minus the rail. */
export function Wide({ className, children }: { className?: string; children: React.ReactNode }) {
  // pb-20, not py-6: the floating Gatsby button is fixed to the bottom-right
  // and would otherwise sit on top of the last row of every page.
  return <div className={cn("mx-auto w-full max-w-[1600px] px-4 pt-6 pb-20 sm:px-6", className)}>{children}</div>;
}

/** Narrow page frame for reading-shaped surfaces (a single student's hours, a form). */
export function Narrow({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-[1100px] px-4 pt-6 pb-20 sm:px-6", className)}>{children}</div>;
}
