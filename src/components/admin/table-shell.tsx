"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Shared shell for the five hand-rolled admin tables: the scroll box, the
 * pinned header row, and the shadows that say which way there is more to see.
 *
 * Why the height is capped rather than sticking the header to the viewport:
 * `overflow-x: auto` (which these tables need, they're wider than a phone)
 * forces `overflow-y` to `auto` as well, which makes the wrapper the scrollport
 * a sticky header would resolve against. With an unbounded height that
 * scrollport never scrolls, so `top-0` would pin the header to a box that
 * itself slides away. Capping the height gives the scrollport somewhere to go.
 *
 * `relative` matters too: the sr-only labels inside these tables are absolutely
 * positioned, and without a positioning context here they escape the scroll box
 * and stretch the page sideways. That cost us a phantom 600px of horizontal
 * scroll on phones once already.
 */

/** The scroll box. Cap leaves room for the page header and filter row above. */
export const TABLE_SCROLLER =
  "relative max-h-[calc(100dvh-13rem)] overflow-auto rounded-xl ring-1 ring-border print:max-h-none print:overflow-visible print:ring-0";

/**
 * Pins the header row. Opaque `bg-muted` on purpose — the translucent
 * `bg-muted/40` these tables used to carry let rows read through the header as
 * they slid under it.
 */
export const STICKY_HEAD = [
  "[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-muted",
  // An inset shadow rather than border-b: a border on a sticky cell rides one
  // pixel off during subpixel scrolling and leaves a flickering hairline gap.
  "[&_thead_th]:shadow-[inset_0_-1px_0_var(--border)]",
].join(" ");

/**
 * The scroll box, plus an edge shadow on whichever side has more table.
 *
 * These tables are 720-980px wide and a phone is 390. On a phone the last
 * column is simply cut off at the edge with nothing to say it continues — the
 * roster's "Last signup" reads as `Pe` and stops. A cut-off column looks
 * identical to a column that ends there, so people don't swipe.
 *
 * The shadows are conditional, not decorative: each one is only rendered while
 * there is actually content past that edge, so reaching the end of the table is
 * something you can see rather than something you find out by trying.
 */
export function TableScroller({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({
      left: el.scrollLeft > 1,
      // 1px of slack: fractional layout widths mean scrollLeft rarely lands
      // exactly on the maximum, which would leave the shadow stuck on forever.
      right: max > 1 && el.scrollLeft < max - 1,
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    // Filtering the roster changes the table's width, and collapsing the rail
    // changes the box's. Neither fires a scroll event.
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => ro.disconnect();
  }, [measure]);

  return (
    // min-w-0 is load-bearing. A grid or flex item is sized by its content
    // unless told otherwise, and the exemption for that rule only applies to
    // boxes whose own overflow is already scrollable. The scroll box inside
    // qualifies; this outer wrapper does not, so without min-w-0 it takes the
    // full 760px of the table and drags the page sideways — which is exactly
    // what it did to /admin/paperwork on a phone the moment this wrapper was
    // introduced.
    <div className={cn("relative min-w-0", className)}>
      <div ref={ref} onScroll={measure} className={TABLE_SCROLLER}>
        {children}
      </div>
      {edges.left && <EdgeShadow side="left" />}
      {edges.right && <EdgeShadow side="right" />}
    </div>
  );
}

function EdgeShadow({ side }: { side: "left" | "right" }) {
  return (
    <div
      aria-hidden
      // inset-y-px / side-px keeps it off the 1px ring, so the box still reads
      // as one bordered rectangle rather than a shadow with a seam.
      className={cn(
        "pointer-events-none absolute inset-y-px w-8",
        side === "left"
          ? "left-px rounded-l-xl bg-gradient-to-r from-foreground/10 to-transparent"
          : "right-px rounded-r-xl bg-gradient-to-l from-foreground/10 to-transparent",
      )}
    />
  );
}
