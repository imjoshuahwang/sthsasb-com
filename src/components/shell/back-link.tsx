import Link from "next/link";
import { cn } from "@/lib/utils";

/** Quiet uppercase "back" link above a page title. */
export function BackLink({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn("label hit focus-ring transition-ui inline-flex items-center gap-1 text-muted-foreground hover:text-foreground", className)}>
      <span aria-hidden="true">&larr;</span> {children}
    </Link>
  );
}
