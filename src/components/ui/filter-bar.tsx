import { cn } from "@/lib/utils";

/** Row of filters/search above a list; wraps on mobile, hairline below. */
export function FilterBar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="search" className={cn("flex flex-wrap items-center gap-2 border-b border-border pb-3", className)}>
      {children}
    </div>
  );
}
