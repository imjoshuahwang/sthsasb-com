// The admin sidebar's item list. Kept separate from the component so the IA
// (order, hrefs, icons) is a single readable list instead of buried in JSX.
//
// Every item here already sits behind the /admin/* layout's `isStaff` gate,
// so nothing below needs its own role check today. `adminOnly` exists so a
// future super-admin-only page (there is precedent: the password-reset card
// on /admin/hours checks `session.isAdmin` itself) has somewhere to hang a
// sidebar-level gate without a signature change.

import type { Role } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  /** Icon name, resolved by src/components/shell/icons.ts. */
  icon: string;
  /** True hides the item for staff who aren't also admins. Unset = visible
   *  to every signed-in staff/admin (the default for all items today). */
  adminOnly?: boolean;
  /** True renders this item as a sub-tab of the item directly above it
   *  (smaller, indented, no bullet) — Students lives under Hours because
   *  everything on the Students page is a per-student rollup of hours. */
  indent?: boolean;
}

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: "LayoutDashboard" },
  { href: "/admin/triage", label: "Triage", icon: "ListChecks" },
  { href: "/admin/opportunities", label: "Opportunities", icon: "CalendarDays" },
  { href: "/admin/signups", label: "Signups", icon: "ClipboardList" },
  { href: "/admin/hours", label: "Hours", icon: "Timer" },
  { href: "/admin/students", label: "Students", icon: "Contact", indent: true },
  { href: "/admin/clubs", label: "Clubs", icon: "Users" },
  { href: "/admin/gatsby", label: "Gatsby", icon: "Sparkles" },
  { href: "/admin/calendar", label: "Calendar", icon: "CalendarRange" },
  { href: "/admin/audit", label: "Audit", icon: "ScrollText" },
];

export function navForRole(role: Role): NavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) => !item.adminOnly || role === "admin");
}
