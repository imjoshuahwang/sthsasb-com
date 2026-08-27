"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronsLeft, LoaderCircle, Menu, Search, X } from "lucide-react";
import { NAV_ICONS } from "@/components/shell/icons";
import { SECTION_LABELS, type NavItem } from "@/lib/nav";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/lib/types";

export const SIDEBAR_COOKIE = "asb_sidebar";

/** Spring, not a fade: the rail should feel like it's being pushed, not dissolved. */
const SPRING = { type: "spring", stiffness: 300, damping: 25 } as const;

export interface SidebarProps {
  items: NavItem[];
  session: SessionUser | null;
  /** Read server-side from the cookie so the first paint is already correct. */
  defaultCollapsed: boolean;
}

export function Sidebar({ items, session, defaultCollapsed }: SidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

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
    return () => { document.body.style.overflow = previous; };
  }, [mobileOpen]);

  const grouped = groupBySection(items);

  const railContent = (
    <div className="flex h-full flex-col gap-1 p-2">
      <div className={cn("flex items-center gap-2 px-1 pb-2", collapsed ? "justify-center" : "justify-between")}>
        {!collapsed && (
          <Link href="/dashboard" className="truncate px-1 text-sm font-semibold tracking-tight text-foreground">
            Santa Teresa ASB
          </Link>
        )}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={`${collapsed ? "Expand" : "Collapse"} sidebar  ⌘\\`}
          className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground ring-1 ring-transparent transition-colors hover:bg-muted hover:text-foreground hover:ring-border"
        >
          <ChevronsLeft className={cn("size-4 transition-transform duration-200", collapsed && "rotate-180")} />
        </button>
      </div>

      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent("asb:open-palette"))}
        className={cn(
          "flex h-8 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground",
          collapsed && "justify-center px-0",
        )}
        title="Search and shortcuts  ⌘K"
      >
        <Search className="size-4 shrink-0" />
        {!collapsed && (
          <>
            <span className="truncate">Search…</span>
            <kbd className="ml-auto rounded border border-border bg-background px-1 font-mono text-[10px] text-muted-foreground">⌘K</kbd>
          </>
        )}
      </button>

      <nav className="mt-1 flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {grouped.map(([section, sectionItems]) => (
          <div key={section} className="flex flex-col gap-0.5">
            {SECTION_LABELS[section] && !collapsed && (
              <p className="px-2 pt-3 pb-1 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                {SECTION_LABELS[section]}
              </p>
            )}
            {SECTION_LABELS[section] && collapsed && <div className="my-2 h-px bg-border" />}
            {sectionItems.map((item) => {
              const Icon = NAV_ICONS[item.icon];
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  // Closes the mobile drawer from the click that navigates.
                  // Watching the pathname in an effect did the same job one
                  // render later, and left the drawer covering the page you
                  // just asked for in between.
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
                      layoutId="sidebar-active"
                      transition={SPRING}
                      className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-foreground"
                    />
                  )}
                  <NavIcon Icon={Icon} />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      {session && (
        <div className={cn("mt-1 border-t border-border pt-2", collapsed && "flex justify-center")}>
          {collapsed ? (
            <span
              title={`${session.name} · ${session.email}`}
              className="flex size-7 items-center justify-center rounded-full bg-foreground/[0.06] text-[11px] font-medium text-foreground"
            >
              {initials(session.name)}
            </span>
          ) : (
            <div className="px-2 py-1">
              <p className="truncate text-sm font-medium text-foreground">{session.name}</p>
              <p className="truncate font-mono text-[11px] text-muted-foreground">{session.email}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Mobile trigger — the rail itself is hidden below lg. */}
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Open navigation"
        className="fixed left-3 top-3 z-50 flex size-9 items-center justify-center rounded-md bg-background text-foreground ring-1 ring-border shadow-sm lg:hidden"
      >
        <Menu className="size-4" />
      </button>

      <motion.aside
        animate={{ width: collapsed ? 56 : 232 }}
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
              className="fixed inset-y-0 left-0 z-50 w-[232px] border-r border-border bg-sidebar lg:hidden"
            >
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="absolute right-2 top-2 z-10 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
              <div className="h-full [&_aside]:hidden">{railContent}</div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

/**
 * The icon slot, which turns into a spinner while its own link is loading.
 *
 * Every page here reads the session cookie, so every route is dynamic and none
 * of them can be fully prefetched — the click always waits on a server render.
 * Locally that's 30-100ms and you'd never notice; against a real database over
 * school wifi it is long enough that a second click feels like the right move,
 * and the second click is what produces the double-submit.
 *
 * `useLinkStatus` comes from `next/link`, not `next/navigation`, and only
 * reports on the `<Link>` it is rendered inside — which is exactly what we
 * want. The one you clicked spins; the other eleven sit still.
 */
function NavIcon({ Icon }: { Icon?: React.ComponentType<{ className?: string }> }) {
  const { pending } = useLinkStatus();
  if (pending) return <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden />;
  return Icon ? <Icon className="size-4 shrink-0" /> : null;
}

function groupBySection(items: NavItem[]): [NavItem["section"], NavItem[]][] {
  const order: NavItem["section"][] = ["main", "manage", "ops"];
  return order
    .map((section) => [section, items.filter((i) => i.section === section)] as [NavItem["section"], NavItem[]])
    .filter(([, list]) => list.length > 0);
}

/** "/" only matches exactly; every other href matches its own subtree. */
function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
