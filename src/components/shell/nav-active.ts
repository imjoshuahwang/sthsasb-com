import type { NavItem } from "@/lib/nav";

/** True when `pathname` belongs to `item`: its own subtree, or any matchPrefixes (e.g. "/o/" marks Opportunities). */
export function isNavActive(pathname: string, item: NavItem): boolean {
  const path = item.href.split("?")[0];
  if (path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`)) return true;
  return (item.matchPrefixes ?? []).some((p) => pathname.startsWith(p));
}

/** Label of the nav item matching `pathname`, longest href first, for the mobile page name. */
export function currentNavLabel(pathname: string, items: NavItem[]): string | undefined {
  return [...items]
    .sort((a, b) => b.href.length - a.href.length)
    .find((i) => isNavActive(pathname, i))?.label;
}
