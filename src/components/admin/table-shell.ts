/**
 * Shared shell classes for the five hand-rolled admin tables.
 *
 * The roster is 40 rows and the audit log is 200. Scrolled past the fold, a
 * bare number in the fifth column stops meaning anything — you have to scroll
 * back up to remember whether it's hours or signups. So the tables scroll
 * inside their own box with the header pinned, instead of scrolling the page
 * out from under their header.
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
  "relative max-h-[calc(100dvh-13rem)] overflow-auto rounded-xl ring-1 ring-border";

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
