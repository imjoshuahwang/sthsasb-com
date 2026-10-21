import Link from "next/link";
import { StatusScreen } from "@/components/shell/status-screen";
import { Button } from "@/components/ui/button";

/**
 * Ported from the superseded dashboard-overhaul line (8c7b77e), adapted to
 * this line's shell: `Container` rather than that line's `Narrow`, and no
 * mention of a ⌘K palette, which does not exist here.
 *
 * Next's stock 404 is a system-font "404 | This page could not be found."
 * floating in the middle of the page with no way out of it. This one offers
 * the two things a person who lands here actually wants: the way home, and
 * the page they were probably reaching for.
 *
 * No "Oops!". A dead link is not a joke and the person reading this is
 * usually mid-task.
 */
export default function NotFound() {
  return (
    <StatusScreen
      eyebrow="404"
      title="There&rsquo;s nothing at this address."
      actions={
        <>
          <Button size="sm" nativeButton={false} render={<Link href="/" />}>
            Browse opportunities
          </Button>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/me" />}>
            My hours
          </Button>
        </>
      }
    >
      The link may be out of date, or the thing it pointed at was deleted.
    </StatusScreen>
  );
}
