// One nav model, three consumers: the sidebar, the ⌘K palette, and Gatsby's
// intent router. Keeping them on the same list is what makes "Gatsby sent me
// here" and "I clicked it myself" land in the same place — and what stops the
// palette from offering an action the current user isn't allowed to take.

import type { Role } from "./types";

export interface NavItem {
  href: string;
  label: string;
  /** lucide-react icon name, resolved by the sidebar. */
  icon: string;
  /** Who may see it. Omitted = everyone signed in. */
  roles?: Role[];
  /** Short phrase shown in the palette and used by Gatsby to match intent. */
  hint?: string;
  /** Extra words the palette should match on but never display. */
  keywords?: string[];
  section: "main" | "manage" | "ops";
}

export const NAV_ITEMS: NavItem[] = [
  // --- everyone ---
  { href: "/dashboard", label: "Dashboard", icon: "LayoutDashboard", roles: ["student"], section: "main", hint: "Where you stand this semester", keywords: ["home", "start", "overview"] },
  { href: "/", label: "Opportunities", icon: "CalendarDays", section: "main", hint: "Sign up for a shift or event", keywords: ["signup", "shifts", "volunteer", "events", "board"] },
  { href: "/me", label: "My Hours", icon: "Clock", roles: ["student"], section: "main", hint: "Your own hours and signups", keywords: ["hours", "progress", "credit", "history"] },
  { href: "/leaderboard", label: "Leaderboard", icon: "Trophy", section: "main", hint: "Who's earned the most hours", keywords: ["ranking", "top", "average"] },
  { href: "/clubs", label: "Clubs", icon: "Users", section: "main", hint: "The active club roster and the intake form", keywords: ["club", "charter", "activation"] },
  { href: "/gatsby", label: "Gatsby", icon: "Sparkles", section: "main", hint: "Say what you're trying to do and get taken there", keywords: ["ai", "assistant", "help", "ask"] },

  // --- staff + admin ---
  { href: "/admin", label: "ASB Dashboard", icon: "Gauge", roles: ["staff", "admin"], section: "manage", hint: "The whole program on one screen", keywords: ["admin", "stats", "overview"] },
  { href: "/admin/today", label: "Today", icon: "CircleCheckBig", roles: ["staff", "admin"], section: "manage", hint: "Check off who actually showed up", keywords: ["attendance", "verify", "check in", "roll"] },
  { href: "/admin/opportunities", label: "Manage opportunities", icon: "ListChecks", roles: ["staff", "admin"], section: "manage", hint: "Create, schedule and edit shifts", keywords: ["new", "draft", "repeat", "capacity"] },
  { href: "/admin/calendar", label: "Calendar", icon: "CalendarRange", roles: ["staff", "admin"], section: "manage", hint: "Every ASB date in one month view", keywords: ["schedule", "month", "plan"] },
  { href: "/admin/signups", label: "Signups", icon: "ClipboardList", roles: ["staff", "admin"], section: "manage", hint: "Rosters per event, remove with a reason", keywords: ["roster", "waitlist", "attendance"] },
  { href: "/admin/hours", label: "Hours", icon: "Timer", roles: ["staff", "admin"], section: "manage", hint: "Adjust student and staff hours", keywords: ["adjust", "credit", "staff hours", "chaperone"] },
  { href: "/admin/students", label: "Roster", icon: "Contact", roles: ["staff", "admin"], section: "manage", hint: "Search students by grade, period, officer, hours", keywords: ["students", "search", "zero hours", "period", "officers"] },

  { href: "/admin/tasks", label: "Tasks", icon: "SquareCheck", roles: ["staff", "admin"], section: "ops", hint: "Delegate a job and see who accepted", keywords: ["delegate", "assign", "todo"] },
  { href: "/admin/messages", label: "Messages", icon: "MessageSquare", roles: ["staff", "admin"], section: "ops", hint: "Group threads with officers and clubs", keywords: ["chat", "groups", "remind"] },
  { href: "/admin/paperwork", label: "Paperwork", icon: "FileText", roles: ["staff", "admin"], section: "ops", hint: "RPOs, fundraisers, activations, transfers", keywords: ["rpo", "fundraiser", "activation", "transfer", "minutes", "drive"] },
  { href: "/admin/clubs", label: "Clubs & activations", icon: "FolderOpen", roles: ["staff", "admin"], section: "ops", hint: "Which clubs are cleared to spend, and the forms behind it", keywords: ["club", "intake", "activation", "tabled"] },
  { href: "/admin/resets", label: "Password resets", icon: "KeyRound", roles: ["staff", "admin"], section: "ops", hint: "Approve or deny, and message the student", keywords: ["password", "locked out", "reset"] },
  { href: "/admin/audit", label: "Audit", icon: "ScrollText", roles: ["staff", "admin"], section: "ops", hint: "Every change, split by what kind it was", keywords: ["log", "history", "who changed"] },
];

export const SECTION_LABELS: Record<NavItem["section"], string> = {
  main: "",
  manage: "Run the program",
  ops: "Operations",
};

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.roles || item.roles.includes(role));
}

// ---------------------------------------------------------------------------
// Shortcuts
// ---------------------------------------------------------------------------
// Every shortcut is a deep link, never a hidden mutation. That's deliberate:
// it means ⌘K, a Gatsby answer, a bookmark and a link pasted into a text
// message all reach the same screen, and nothing irreversible ever happens
// from a fuzzy match on a half-typed phrase.

export interface Shortcut {
  id: string;
  label: string;
  href: string;
  roles?: Role[];
  /** Single-letter chord shown as "G then O" — pressed after the palette opens. */
  chord?: string;
  keywords?: string[];
  group: "Create" | "Go to" | "Review" | "Export";
}

export const SHORTCUTS: Shortcut[] = [
  { id: "new-opportunity", label: "New opportunity", href: "/admin/opportunities?new=1", roles: ["staff", "admin"], chord: "N", group: "Create", keywords: ["add", "shift", "event", "post"] },
  { id: "new-repeating", label: "New repeating opportunity", href: "/admin/opportunities?new=1&repeat=1", roles: ["staff", "admin"], group: "Create", keywords: ["weekly", "every tuesday", "recurring"] },
  { id: "new-task", label: "Delegate a task", href: "/admin/tasks?new=1", roles: ["staff", "admin"], chord: "T", group: "Create", keywords: ["assign", "todo", "delegate"] },
  { id: "new-group", label: "Start a group thread", href: "/admin/messages?new=1", roles: ["staff", "admin"], group: "Create", keywords: ["message", "chat", "remind"] },
  { id: "add-staff-hours", label: "Log staff hours", href: "/admin/hours?tab=staff", roles: ["staff", "admin"], group: "Create", keywords: ["chaperone", "teacher", "advisor"] },

  { id: "verify-today", label: "Verify who showed up today", href: "/admin/today", roles: ["staff", "admin"], chord: "V", group: "Review", keywords: ["attendance", "check off", "roll call", "end of day"] },
  { id: "zero-hours", label: "Students with zero hours", href: "/admin/students?filter=zero", roles: ["staff", "admin"], chord: "Z", group: "Review", keywords: ["nobody", "no hours", "behind", "at risk"] },
  { id: "with-hours", label: "Students with hours", href: "/admin/students?filter=has", roles: ["staff", "admin"], group: "Review", keywords: ["earned", "logged"] },
  { id: "officers", label: "Officers only", href: "/admin/students?filter=officers", roles: ["staff", "admin"], group: "Review", keywords: ["exec", "council", "class officers"] },
  { id: "pending-resets", label: "Pending password resets", href: "/admin/resets", roles: ["staff", "admin"], chord: "P", group: "Review", keywords: ["locked out", "password"] },
  { id: "tabled", label: "Tabled paperwork", href: "/admin/paperwork?status=tabled", roles: ["staff", "admin"], group: "Review", keywords: ["rpo", "blocked", "rejected", "missing form"] },
  { id: "drafts", label: "Draft opportunities", href: "/admin/opportunities?view=draft", roles: ["staff", "admin"], chord: "D", group: "Review", keywords: ["unpublished", "not posted", "saved"] },

  { id: "export-hours", label: "Export hours CSV", href: "/api/export?table=hours", roles: ["staff", "admin"], group: "Export", keywords: ["download", "spreadsheet", "csv"] },
  { id: "export-signups", label: "Export signups CSV", href: "/api/export?table=signups", roles: ["staff", "admin"], group: "Export", keywords: ["download", "roster", "csv"] },

  { id: "my-hours", label: "My hours", href: "/me", roles: ["student"], chord: "H", group: "Go to", keywords: ["progress", "credit"] },
  { id: "browse", label: "Browse opportunities", href: "/", chord: "O", group: "Go to", keywords: ["sign up", "volunteer"] },
  { id: "ask-gatsby", label: "Ask Gatsby", href: "/gatsby", chord: "G", group: "Go to", keywords: ["ai", "help", "where do i"] },
];

export function shortcutsFor(role: Role): Shortcut[] {
  return SHORTCUTS.filter((s) => !s.roles || s.roles.includes(role));
}
