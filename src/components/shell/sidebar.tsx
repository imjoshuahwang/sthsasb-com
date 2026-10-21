"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import { isNavActive } from "@/components/shell/nav-active";
import { Menu, Settings } from "lucide-react";
import { GatsbyWordmark } from "@/components/shell/brand";
import { NAV_ICONS } from "@/components/shell/icons";
import { ADMIN_HOTKEYS, navForRole } from "@/lib/nav";
import type { NavItem } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { MOTION_CLASS } from "@/lib/motion";
import { SignOutButton } from "@/components/student/sign-out-button";
import { NavActiveIndicator, MobileDrawer } from "@/components/shell/sidebar-overlays";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SessionUser } from "@/lib/types";

const SIDEBAR_WIDTH = 224;

export interface SidebarProps {
  session: SessionUser;
}

export function Sidebar({ session }: SidebarProps) {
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
          <GatsbyWordmark priority className="h-14 w-auto" />
        </Link>
      </div>

      <nav className="mt-1 flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {items.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isActive(pathname, searchParams, item, parentsWithSubTabs);
          return (
            <Fragment key={item.href}>
            {item.section ? (
              <p className="label mt-3 px-2 pb-1 text-muted-foreground first:mt-0">{item.section}</p>
            ) : null}
            <Link
              href={item.href}
              // Closes the mobile drawer from the click that navigates, so it
              // never covers the page you just asked for.
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-10 items-center gap-2.5 rounded-sm px-2 text-[13px] uppercase tracking-[0.08em] transition-ui hit lg:h-8",
                MOTION_CLASS.control,
                item.indent && "ml-5 h-9 gap-2 text-[13px] lg:h-7",
                active
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {active && <NavActiveIndicator />}
              {Icon ? <Icon className={cn("shrink-0", item.indent ? "size-3.5" : "size-4")} /> : null}
              <span className="truncate">{item.label}</span>
            </Link>
            </Fragment>
          );
        })}
      </nav>

      <div className="mt-1 border-t border-border pt-2">
        <DropdownMenu>
          <DropdownMenuTrigger
            className={`${MOTION_CLASS.profileMenu} ${MOTION_CLASS.control} flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted data-popup-open:bg-muted`}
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
      {/* Mobile top bar (issue #50): a hairline-ruled strip with the menu
          button and the logo, h-14 so the shells' existing pt-14 clears it. */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center border-b border-border bg-background px-3 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          className={`${MOTION_CLASS.menuButton} ${MOTION_CLASS.control} ${MOTION_CLASS.press} flex size-11 items-center justify-center rounded-sm text-foreground hover:bg-muted`}
        >
          <Menu className="size-5" />
        </button>
        <Link href="/admin" className="mx-auto flex items-center"><GatsbyWordmark className="h-8 w-auto" /></Link>
        <span aria-hidden className="size-11" />
      </header>

      <aside
        style={{ width: SIDEBAR_WIDTH }}
        className="sticky top-0 hidden h-dvh shrink-0 border-r border-border bg-sidebar lg:block"
      >
        {railContent}
      </aside>

      <MobileDrawer open={mobileOpen} onClose={() => setMobileOpen(false)}>
        {railContent}
      </MobileDrawer>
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
  if (!isNavActive(pathname, item)) return false;

  if (!item.activeParam) return !parentsWithSubTabs.has(path) && isNavActive(pathname, item);

  const current = params.get(item.activeParam.key);
  if (current === null) return item.activeParam.isDefault === true;
  return current === item.activeParam.value;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
