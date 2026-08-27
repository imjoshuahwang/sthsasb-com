"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/triage", label: "Triage" },
  { href: "/admin/opportunities", label: "Opportunities" },
  { href: "/admin/signups", label: "Signups" },
  { href: "/admin/hours", label: "Hours" },
  { href: "/admin/clubs", label: "Clubs" },
  { href: "/admin/gatsby", label: "Gatsby" },
  { href: "/admin/audit", label: "Audit" },
];

export function AdminTabNav() {
  const pathname = usePathname();

  return (
    <nav className="-mb-px flex min-w-0 gap-1 overflow-x-auto">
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
              "whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "border-primary text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
