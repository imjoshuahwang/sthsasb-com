"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, ExternalLink, Menu, Settings, X } from "lucide-react";
import { GatsbyWordmark } from "@/components/shell/brand";
import { NAV_ICONS } from "@/components/shell/icons";
import { ADMIN_HOTKEYS, navForRole } from "@/lib/nav";
import type { NavItem } from "@/lib/nav";
import { canSeeDrive } from "@/lib/auth/permissions";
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

const SIDEBAR_WIDTH = 224;

export interface SidebarProps {
  session: SessionUser;
  /** From schoolContext (src/lib/gatsby/school-context.ts) — surfaced in the
   *  profile popover's Integrations section, not as a top-level nav item. */
  driveUrl: string;
  driveUrlMisconfigured: boolean;
}

export function Sidebar({ session, driveUrl, driveUrlMisconfigured }: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const items = navForRole(session.role);
  // Paths that have query-string sub-tabs beneath them (today: /admin/hours).
  // Their parent row must NOT also light up, or /admin/hours?tab=staff shows
  // two highlighted items — "Hours" and "Staff" — for one destination.
  const parentsWithSubTabs = new Set(
    items.filter((i) => i.activeParam).map((i) => i.href.split("?")[0]),
  );
  // No student profile exists in the admin shell (this sidebar only ever
  // renders for staff/admin sessions), so the officer-scope branch of
  // canSeeDrive never applies here — this narrows to "is this session an
  // admin", but goes through the shared helper so the rule lives in one place.
  const canDrive = canSeeDrive({ session });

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

  // "g" then a letter — see ADMIN_HOTKEYS in src/lib/nav.ts (also the source
  // for the list documented on /admin/settings). Mounted once here rather
  // than per-page since the sidebar is the one thing every /admin/* route
  // renders — this is also this sidebar's replacement for the collapse
  // shortcut it lost when it became fixed-width (see nav.ts's comment on
  // that).
  const awaitingSecondKey = useRef(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    function isTypingTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      return (
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
      );
    }

    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;

      if (awaitingSecondKey.current) {
        awaitingSecondKey.current = false;
        if (resetTimer.current) clearTimeout(resetTimer.current);
        const hotkey = ADMIN_HOTKEYS.find((h) => h.keys === `g ${e.key.toLowerCase()}`);
        if (hotkey) {
          e.preventDefault();
          router.push(hotkey.href);
        }
        return;
      }

      if (e.key.toLowerCase() === "g") {
        awaitingSecondKey.current = true;
        // A chord that's never completed shouldn't silently eat the next
        // unrelated keystroke a second later.
        resetTimer.current = setTimeout(() => {
          awaitingSecondKey.current = false;
        }, 1000);
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, [router]);

  const railContent = (
    <div className="flex h-full flex-col gap-1 p-2">
      <div className="-mx-2 -mt-2 flex flex-col gap-1 px-3 pt-3 pb-3">
        <Link href="/admin" className="flex justify-center">
          <GatsbyWordmark priority />
        </Link>
      </div>

      <nav className="mt-1 flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {items.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isActive(pathname, searchParams, item, parentsWithSubTabs);
          return (
            <Link
              key={item.href}
              href={item.href}
              // Closes the mobile drawer from the click that navigates, so it
              // never covers the page you just asked for.
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors",
                item.indent && "ml-5 h-7 gap-2 text-[13px]",
                active
                  ? "bg-foreground/[0.06] font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {active && (
                <motion.span
                  layoutId="admin-sidebar-active"
                  transition={{ type: "spring", stiffness: 300, damping: 25 }}
                  className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-foreground"
                />
              )}
              {Icon ? <Icon className={cn("shrink-0", item.indent ? "size-3.5" : "size-4")} /> : null}
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-1 border-t border-border pt-2">
        <DropdownMenu>
          <DropdownMenuTrigger
            className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted data-popup-open:bg-muted"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06] text-[11px] font-medium text-foreground">
              {initials(session.name)}
            </span>
            <span className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-foreground">{session.name}</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">{session.email}</p>
            </span>
            <Settings className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56">
            {canDrive && (
              <>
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
              </>
            )}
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

      <aside
        style={{ width: SIDEBAR_WIDTH }}
        className="sticky top-0 hidden h-dvh shrink-0 border-r border-border bg-sidebar lg:block"
      >
        {railContent}
      </aside>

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
              transition={{ type: "spring", stiffness: 300, damping: 25 }}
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
/** Sub-tabs that differ only by query string (Hours → Students/Staff) can't be
 *  matched on pathname alone — every sibling would light up at once. When an
 *  item declares `activeParam`, the current `?key=` has to agree too, with an
 *  absent param counting as the `isDefault` item (which is what the page does
 *  with no `?tab=`). Conversely a bare parent row whose path has sub-tabs
 *  never claims active for itself; its child does. */
function isActive(
  pathname: string,
  params: URLSearchParams,
  item: NavItem,
  parentsWithSubTabs: Set<string>,
): boolean {
  const path = item.href.split("?")[0];
  if (path === "/admin") return pathname === "/admin";
  const pathMatches = pathname === path || pathname.startsWith(`${path}/`);
  if (!pathMatches) return false;

  if (!item.activeParam) return !parentsWithSubTabs.has(path);

  const current = params.get(item.activeParam.key);
  if (current === null) return item.activeParam.isDefault === true;
  return current === item.activeParam.value;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
