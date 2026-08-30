"use client";

import Link from "next/link";
import { AlertTriangle, ExternalLink, LogIn, Settings } from "lucide-react";
import { STUDENT_NAV_ITEMS, STUDENT_SIDEBAR_COOKIE } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/student/sign-out-button";
import { SidebarShell } from "@/components/shell/sidebar-shell";
import { GatsbyMark, GatsbyWordmark } from "@/components/shell/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { canSeeDrive } from "@/lib/auth/permissions";
import type { StudentProfile } from "@/lib/types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { SessionUser } from "@/lib/types";

export interface StudentSidebarProps {
  /** Null for anonymous visitors — "/", "/leaderboard", and "/clubs" are all
   *  reachable signed out (see src/app/(site)/page.tsx). The footer swaps to
   *  a "Sign in" prompt instead of the profile popover in that case. */
  session: SessionUser | null;
  /** Read server-side from the cookie so the first paint is already correct. */
  defaultCollapsed: boolean;
  /** From schoolContext (src/lib/gatsby/school-context.ts) — surfaced in the
   *  profile popover's Integrations section, not as a top-level nav item. */
  driveUrl: string;
  driveUrlMisconfigured: boolean;
  /** Null when signed out, or when the signed-in user has no student profile
   *  row yet. Only used for canSeeDrive() — nothing else here reads it. */
  profile: StudentProfile | null;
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
  defaultCollapsed,
  driveUrl,
  driveUrlMisconfigured,
  profile,
}: StudentSidebarProps) {
  return (
    <SidebarShell
      items={STUDENT_NAV_ITEMS}
      logoHref="/"
      cookieName={STUDENT_SIDEBAR_COOKIE}
      defaultCollapsed={defaultCollapsed}
      activeIndicatorId="student-sidebar-active"
      logo={<GatsbyWordmark className="h-9 w-auto" />}
      collapsedLogo={<GatsbyMark className="size-7" />}
      footer={(collapsed) =>
        session ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                "flex items-center gap-2.5 rounded-md text-left outline-none transition-colors hover:bg-muted data-popup-open:bg-muted",
                collapsed ? "size-7 justify-center" : "w-full px-2 py-1.5",
              )}
            >
              {collapsed ? (
                <span
                  title={`${session.name} · ${session.email}`}
                  className="flex size-7 items-center justify-center rounded-full bg-foreground/[0.06] text-[11px] font-medium text-foreground"
                >
                  {initials(session.name)}
                </span>
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{session.name}</p>
                    <p className="truncate font-mono text-[11px] text-muted-foreground">{session.email}</p>
                  </span>
                  <Settings className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                </>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-56">
              <div className="px-1.5 py-1">
                <ThemeToggle />
              </div>
              {canSeeDrive({ session, profile }) && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Integrations</DropdownMenuLabel>
                    <div className="flex items-center gap-1 px-1.5">
                      <DropdownMenuItem
                        render={<a href={driveUrl} target="_blank" rel="noreferrer" />}
                        className="-mx-1.5 flex-1"
                      >
                        <ExternalLink className="size-4" />
                        STHS Drive
                      </DropdownMenuItem>
                      {driveUrlMisconfigured && (
                        <Tooltip>
                          <TooltipTrigger
                            aria-label="STHS Drive link is not configured"
                            className="inline-flex items-center justify-center rounded-full p-1 text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                          >
                            <AlertTriangle className="size-3.5" />
                          </TooltipTrigger>
                          <TooltipContent>
                            STHS_GOOGLE_DRIVE_URL isn&apos;t set — this links to the generic Drive homepage, not the ASB folder.
                          </TooltipContent>
                        </Tooltip>
                      )}
                    </div>
                  </DropdownMenuGroup>
                </>
              )}
              <DropdownMenuSeparator />
              <div className="p-0.5">
                <SignOutButton className="w-full justify-start gap-1.5 px-1.5 py-1 text-sm font-normal" />
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : collapsed ? (
          <Button
            size="icon"
            variant="ghost"
            aria-label="Sign in"
            title="Sign in"
            nativeButton={false}
            render={<Link href="/login" />}
          >
            <LogIn className="size-4" />
          </Button>
        ) : (
          <Button size="sm" className="w-full" nativeButton={false} render={<Link href="/login" />}>
            Sign in
          </Button>
        )
      }
    />
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
