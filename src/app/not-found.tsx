import Link from "next/link";
import { Narrow } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";

/**
 * Next's stock 404 is a system-font "404 | This page could not be found."
 * floating in the middle of the page with no way out of it. This one renders
 * inside the app shell — so the rail is still there — and offers the two
 * things a person who lands here actually wants: the way home, and the search
 * they were probably reaching for.
 *
 * No "Oops!". A dead link is not a joke and the person reading this is usually
 * mid-task.
 */
export default function NotFound() {
  return (
    <Narrow className="flex flex-col items-center gap-4 pt-24 text-center">
      <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">404</p>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">There&rsquo;s nothing at this address.</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        The link may be out of date, or the thing it pointed at was deleted. Everything that does exist is one
        keystroke away — press <Kbd>⌘K</Kbd> to search shifts, students and shortcuts by name.
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" nativeButton={false} render={<Link href="/dashboard" />}>
          Back to the dashboard
        </Button>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/" />}>
          Browse open shifts
        </Button>
      </div>
    </Narrow>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded border border-border bg-muted px-1 font-mono text-[11px] text-foreground">{children}</kbd>
  );
}
