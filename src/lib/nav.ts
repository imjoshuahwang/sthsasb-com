// The admin sidebar's item list. Kept separate from the component so the IA
// (order, hrefs, icons) is a single readable list instead of buried in JSX.
//
// Every item here already sits behind the /admin/* layout's `isStaff` gate,
// so nothing below needs its own role check today. `adminOnly` exists so a
// future super-admin-only page (there is precedent: the password-reset card
// on /admin/hours checks `session.isAdmin` itself) has somewhere to hang a
// sidebar-level gate without a signature change.

import type { Role } from "@/lib/types";

/** Cookie the student sidebar's collapse toggle writes to and the student
 *  shell reads server-side to pick the first-paint width. Lives here — not
 *  in student-sidebar.tsx — because that file is a "use client" module: a
 *  plain string constant exported from a client module does not cross back
 *  to a server component import (only the component itself gets a client
 *  reference), so app-shell.tsx would see `undefined` instead of the cookie
 *  name. The admin sidebar has no collapse toggle (deliberately fixed-width
 *  — see the shell overhaul commit), so it needs no equivalent cookie. */
export const STUDENT_SIDEBAR_COOKIE = "asb_student_sidebar";

export interface NavItem {
  href: string;
  label: string;
  /** Icon name, resolved by src/components/shell/icons.ts. */
  icon: string;
  /** True hides the item for staff who aren't also admins. Unset = visible
   *  to every signed-in staff/admin (the default for all items today). */
  adminOnly?: boolean;
  /** True renders this item as a sub-tab of the item directly above it
   *  (smaller, indented, no bullet) — Students/Staff live under Hours
   *  because both are per-person rollups of the same hours ledger. */
  indent?: boolean;
  /** For sub-tabs that differ only by query string (Hours → Students/Staff,
   *  both /admin/hours). Path equality alone would light up every sibling at
   *  once, so the sidebar additionally matches `?<key>=<value>` — treating a
   *  missing param as this item when `isDefault` is set, which is what the
   *  page itself does with an absent `?tab=`. */
  activeParam?: { key: string; value: string; isDefault?: boolean };
}

export const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: "/admin", label: "Dashboard", icon: "LayoutDashboard" },
  // No Gatsby entry. The assistant is parked (2026-08-30): /admin/gatsby still
  // renders for anyone who types the URL, but it is deliberately absent from
  // the sidebar, the hotkeys, the dashboard, and the FAB until it earns a
  // place back. Removing the nav item is the whole change — the page, its
  // route, the chat component and the API all stay exactly where they are.
  { href: "/admin/triage", label: "Triage", icon: "ListChecks" },
  { href: "/admin/opportunities", label: "Opportunities", icon: "CalendarDays" },
  { href: "/admin/signups", label: "Signups", icon: "ClipboardList" },
  { href: "/admin/hours", label: "Hours", icon: "Timer" },
  // Two sub-tabs of one page, not two pages: /admin/hours already renders a
  // Students/Staff population toggle, and these drive it via ?tab= so each
  // half is linkable. /admin/students stays reachable (Hours rows link into
  // it) but has no sidebar entry of its own — two items labelled "Students"
  // pointing at different pages is a worse IA than one.
  { href: "/admin/hours?tab=students", label: "Students", icon: "Contact", indent: true,
    activeParam: { key: "tab", value: "students", isDefault: true } },
  { href: "/admin/hours?tab=staff", label: "Staff", icon: "Briefcase", indent: true,
    activeParam: { key: "tab", value: "staff" } },
  { href: "/admin/clubs", label: "Clubs", icon: "Users" },
  { href: "/admin/calendar", label: "Calendar", icon: "CalendarRange" },
  { href: "/admin/audit", label: "Audit", icon: "ScrollText" },
  { href: "/admin/settings", label: "Settings", icon: "Settings" },
];

/** Two-key chords ("g" then a letter, gmail/Linear-style) the admin sidebar
 *  listens for globally — see the keydown handler in sidebar.tsx. Declared
 *  here, next to the nav items they jump to, so the sidebar's listener and
 *  the settings page's "Hotkeys" section read the same list instead of two
 *  hand-kept copies drifting apart. Deliberately short: a document shortcut
 *  is only worth having for the handful of pages people jump to constantly,
 *  not a full command palette. */
export interface Hotkey {
  keys: string; // e.g. "g d" — rendered as-is on the settings page.
  label: string;
  href: string;
}

export const ADMIN_HOTKEYS: Hotkey[] = [
  { keys: "g d", label: "Go to Dashboard", href: "/admin" },
  { keys: "g t", label: "Go to Triage", href: "/admin/triage" },
  { keys: "g s", label: "Go to Settings", href: "/admin/settings" },
];

export function navForRole(role: Role): NavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) => !item.adminOnly || role === "admin");
}

// The student-facing sidebar's item list — separate from ADMIN_NAV_ITEMS on
// purpose. Staff/admins get the Gatsby-branded admin shell; students get
// this one. Never merge the two lists — a student must never see an admin
// link (or vice versa) just because they share a component.
export const STUDENT_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Opportunities", icon: "CalendarDays" },
  { href: "/me", label: "My Hours", icon: "Timer" },
  { href: "/leaderboard", label: "Leaderboard", icon: "Trophy" },
  // No Clubs entry: the club directory is staff-facing work-in-progress, so
  // it is hidden from the student sidebar. /clubs still renders for anyone
  // holding the URL — this is a nav decision, not an access-control one.
];
