"use client";

// Shared chrome between the admin sidebar (src/components/shell/sidebar.tsx)
// and the student sidebar (src/components/shell/student-sidebar.tsx): the
// collapsible rail, mobile drawer, keyboard shortcut, and nav-item list.
// Branding (logo) and the footer (profile popover vs. sign-in prompt) differ
// enough between the two audiences that they stay as render props here
// rather than being baked in — but the two callers must NEVER share a
// NavItem list. Each passes its own.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronsLeft, Menu, X } from "lucide-react";
import { NAV_ICONS } from "@/components/shell/icons";
import { cn } from "@/lib/utils";
import type { NavItem } from "@/lib/nav";

/** Spring, not a fade: the rail should feel like it's being pushed, not dissolved. */
const SPRING = { type: "spring", stiffness: 300, damping: 25 } as const;

const COLLAPSED_WIDTH = 56;
const EXPANDED_WIDTH = 224;

export interface SidebarShellProps {
  items: NavItem[];
  /** Where the logo links to when clicked (collapsed or expanded). */
  logoHref: string;
  /** Full lockup shown when the rail is expanded. */
  logo: React.ReactNode;
  /** Compact mark shown when the rail is collapsed to an icon rail. */
  collapsedLogo: React.ReactNode;
  /** Cookie the collapse toggle writes to — distinct per shell so an admin's
   *  and a student's collapse preference never fight over one value. */
  cookieName: string;
  /** Read server-side from the cookie so the first paint is already correct. */
  defaultCollapsed: boolean;
  /** `motion.span layoutId` for the active-item indicator — must differ
   *  between shells so two mounted sidebars never share a layout animation. */
  activeIndicatorId: string;
  /** Footer block (profile popover, sign-in prompt, ...); receives the
   *  current collapsed state so it can swap between icon-only and full. */
  footer: (collapsed: boolean) => React.ReactNode;
}

export function SidebarShell({
  items,
  logoHref,
  logo,
  collapsedLogo,
  cookieName,
  defaultCollapsed,
  activeIndicatorId,
  footer,
}: SidebarShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);

  const toggle = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      document.cookie = `${cookieName}=${next ? "1" : "0"}; path=/; max-age=${400 * 24 * 60 * 60}; samesite=lax`;
      return next;
    });
  }, [cookieName]);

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
            href={logoHref}
            aria-label="Home"
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-sm font-bold text-foreground"
          >
            {collapsedLogo}
          </Link>
        </div>
      ) : (
        // Bleeds past the rail's own p-2 gutter (-mx-2 cancels it, px-3
        // adds back a smaller, tighter margin) so the enlarged wordmark has
        // room to breathe at ~3x its old height without the collapse button
        // competing for the same row's width — logo on its own row, button
        // beneath it, right-aligned.
        <div className="-mx-2 -mt-2 flex flex-col gap-1 px-3 pt-3 pb-3">
          <Link href={logoHref} className="flex justify-center">
            {logo}
          </Link>
          {/* Collapsing only affects the persistent desktop rail — the mobile
              drawer is a full-overlay with its own X close button, so this
              toggle has nothing to do there and would just leave a dead
              icon-rail behind the drawer's close control. */}
          <button
            type="button"
            onClick={toggle}
            aria-label="Collapse sidebar"
            title="Collapse sidebar  ⌘\\"
            className="hidden size-7 shrink-0 items-center justify-center self-end rounded-md text-muted-foreground ring-1 ring-transparent transition-colors hover:bg-muted hover:text-foreground hover:ring-border lg:flex"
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
          className="mb-1 hidden size-7 shrink-0 items-center justify-center self-center rounded-md text-muted-foreground ring-1 ring-transparent transition-colors hover:bg-muted hover:text-foreground hover:ring-border lg:flex"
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
                  layoutId={activeIndicatorId}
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
        {footer(collapsed)}
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile trigger — the rail itself is hidden below lg. Neither shell
          renders a site-wide top bar above this, so this sits at top-3 flush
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

/** Exact match for the root of a shell (e.g. "/admin" or "/"); every other
 *  href matches its own subtree. */
function isActive(pathname: string, href: string): boolean {
  if (href === "/admin" || href === "/") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
