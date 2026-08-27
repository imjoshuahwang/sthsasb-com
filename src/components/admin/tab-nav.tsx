"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// MVP scope: Pham's daily path only. Paperwork, Meeting, Review and Clubs are
// PARKED — those pages still exist and work at their URLs, they're just not
// in the tab bar until we unpark them. Password resets don't get their own
// tab — they live on the Dashboard (the badge below points there), so Pham
// only has one place to check.
const TABS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/events", label: "Events" },
  { href: "/admin/signups", label: "Signups" },
  { href: "/admin/hours", label: "Hours" },
  { href: "/admin/roster", label: "Roster" },
  { href: "/admin/audit", label: "Audit" },
];

export function AdminTabNav({ pendingResetsCount = 0 }: { pendingResetsCount?: number }) {
  const pathname = usePathname();

  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto">
      {TABS.map((tab) => {
        const active =
          tab.href === "/admin"
            ? pathname === "/admin"
            : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
            {tab.href === "/admin" && pendingResetsCount > 0 && (
              <span
                className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-destructive px-1 text-[0.65rem] font-semibold tabular-nums text-white"
                aria-label={`${pendingResetsCount} pending password reset${pendingResetsCount === 1 ? "" : "s"}`}
              >
                {pendingResetsCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
