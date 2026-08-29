"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ChevronsLeft, ExternalLink, Menu, Settings, X } from "lucide-react";
import { NAV_ICONS } from "@/components/shell/icons";
import { navForRole, SIDEBAR_COOKIE } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { SignOutButton } from "@/components/student/sign-out-button";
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

/** Spring, not a fade: the rail should feel like it's being pushed, not dissolved. */
const SPRING = { type: "spring", stiffness: 300, damping: 25 } as const;

const COLLAPSED_WIDTH = 56;
const EXPANDED_WIDTH = 224;

export interface SidebarProps {
  session: SessionUser;
  /** Read server-side from the cookie so the first paint is already correct. */
  defaultCollapsed: boolean;
  /** From schoolContext (src/lib/gatsby/school-context.ts) — surfaced in the
   *  profile popover's Integrations section, not as a top-level nav item. */
  driveUrl: string;
  driveUrlMisconfigured: boolean;
}

export function Sidebar({ session, defaultCollapsed, driveUrl, driveUrlMisconfigured }: SidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const items = navForRole(session.role);

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      document.cookie = `${SIDEBAR_COOKIE}=${next ? "1" : "0"}; path=/; max-age=${400 * 24 * 60 * 60}; samesite=lax`;
      return next;
    });
  }, []);

  // ⌘\ toggles the rail — the same shortcut Linear and VS Code use, so nobody
  // has to learn a new one.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggle();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  // A fixed drawer must own the scroll gesture. Otherwise a swipe on its
  // scrim moves the page behind it and returns the person somewhere else when
  // they close the navigation.
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mobileOpen]);

  const railContent = (
    <div className="flex h-full flex-col gap-1 p-2">
      {collapsed ? (
        <div className="flex justify-center px-1 pb-3">
          <Link
            href="/admin"
            aria-label="Gatsby"
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-sm font-bold text-foreground"
          >
            G
          </Link>
        </div>
      ) : (
        // Bleeds past the rail's own p-2 gutter (-mx-2 cancels it, px-3
        // adds back a smaller, tighter margin) so the enlarged wordmark has
        // room to breathe at ~3x its old height without the collapse button
        // competing for the same row's width — logo on its own row, button
        // beneath it, right-aligned.
        <div className="-mx-2 -mt-2 flex flex-col gap-1 px-3 pt-3 pb-3">
          <Link href="/admin" className="flex justify-center">
            <Image
              src="/gatsby-logo.png"
              alt="Gatsby"
              width={214}
              height={72}
              priority
              className="max-w-full object-contain"
            />
          </Link>
          <button
            type="button"
            onClick={toggle}
            aria-label="Collapse sidebar"
            title="Collapse sidebar  ⌘\\"
            className="flex size-7 shrink-0 items-center justify-center self-end rounded-md text-muted-foreground ring-1 ring-transparent transition-colors hover:bg-muted hover:text-foreground hover:ring-border"
          >
            <ChevronsLeft className="size-4" />
          </button>
        </div>
      )}
      {collapsed && (
        <button
          type="button"
          onClick={toggle}
          aria-label="Expand sidebar"
          title="Expand sidebar  ⌘\\"
          className="mb-1 flex size-7 shrink-0 items-center justify-center self-center rounded-md text-muted-foreground ring-1 ring-transparent transition-colors hover:bg-muted hover:text-foreground hover:ring-border"
        >
          <ChevronsLeft className="size-4 rotate-180" />
        </button>
      )}

      <nav className="mt-1 flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {items.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              // Closes the mobile drawer from the click that navigates, so it
              // never covers the page you just asked for.
              onClick={() => setMobileOpen(false)}
              title={collapsed ? item.label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors",
                collapsed && "justify-center px-0",
                active
                  ? "bg-foreground/[0.06] font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {active && (
                <motion.span
                  layoutId="admin-sidebar-active"
                  transition={SPRING}
                  className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-foreground"
                />
              )}
              {Icon ? <Icon className="size-4 shrink-0" /> : null}
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className={cn("mt-1 border-t border-border pt-2", collapsed && "flex justify-center")}>
        <DropdownMenu>
          <DropdownMenuTrigger
            className={cn(
              "flex items-center gap-2 rounded-md text-left outline-none transition-colors hover:bg-muted data-popup-open:bg-muted",
              collapsed ? "size-7 justify-center" : "w-full px-2 py-1",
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
            <DropdownMenuSeparator />
            <div className="p-0.5">
              <SignOutButton className="w-full justify-start gap-1.5 px-1.5 py-1 text-sm font-normal" />
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile trigger — the rail itself is hidden below lg. Admin routes
          render no site-wide NavBar above this shell (only public routes
          do, via src/app/(site)/layout.tsx), so this sits at top-3 flush
          with the top of the viewport instead of below a bar that isn't
          there. */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Open navigation"
        className="fixed left-3 top-3 z-40 flex size-9 items-center justify-center rounded-md bg-background text-foreground ring-1 ring-border shadow-sm lg:hidden"
      >
        <Menu className="size-4" />
      </button>

      <motion.aside
        animate={{ width: collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH }}
        transition={SPRING}
        className="sticky top-0 hidden h-dvh shrink-0 border-r border-border bg-sidebar lg:block"
      >
        {railContent}
      </motion.aside>

      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 z-50 bg-foreground/20 lg:hidden"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={SPRING}
              className="fixed inset-y-0 left-0 z-50 w-[224px] border-r border-border bg-sidebar lg:hidden"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="absolute right-2 top-2 z-10 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
              {railContent}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

/** "/admin" only matches exactly; every other href matches its own subtree. */
function isActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
