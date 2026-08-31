"use client";

import Link from "next/link";
import { Settings } from "lucide-react";
import { STUDENT_NAV_ITEMS } from "@/lib/nav";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/student/sign-out-button";
import { SidebarShell } from "@/components/shell/sidebar-shell";
import { GatsbyWordmark } from "@/components/shell/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SessionUser } from "@/lib/types";

export interface StudentSidebarProps {
  /** Null for anonymous visitors — "/", "/leaderboard", and "/clubs" are all
   *  reachable signed out (see src/app/(site)/page.tsx). The footer swaps to
   *  a "Sign in" prompt instead of the profile popover in that case. */
  session: SessionUser | null;
}

/**
 * Mirrors the admin Sidebar's chrome (see sidebar.tsx) via the shared
 * SidebarShell, but with the student nav list and student branding.
 *
 * Reversed decision (was: "Student-facing brand: STHS ASB. Admin shell + AI:
 * Gatsby," per plans/gatsby-overhaul/COORDINATOR.md) — the product owner now
 * wants Gatsby as the single brand everywhere, students included. See
 * src/components/shell/brand.tsx for the shared marks this pulls from.
 */
export function StudentSidebar({
  session,
}: StudentSidebarProps) {
  return (
    <SidebarShell
      items={STUDENT_NAV_ITEMS}
      logoHref="/"
      activeIndicatorId="student-sidebar-active"
      logo={<GatsbyWordmark className="h-14 w-auto" />}
      footer={
        session ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted data-popup-open:bg-muted"
            >
              <span className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">{session.name}</p>
                <p className="truncate font-mono text-[11px] text-muted-foreground">{session.email}</p>
              </span>
              <Settings className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-56">
              <div className="px-1.5 py-1">
                <ThemeToggle />
              </div>
              <DropdownMenuSeparator />
              <div className="p-0.5">
                <SignOutButton className="w-full justify-start gap-1.5 px-1.5 py-1 text-sm font-normal" />
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button size="sm" className="w-full" nativeButton={false} render={<Link href="/login" />}>
            Sign in
          </Button>
        )
      }
    />
  );
}
