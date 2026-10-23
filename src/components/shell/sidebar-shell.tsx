"use client";

// Shared chrome for the student sidebar: a fixed desktop rail, mobile drawer,
// and nav-item list.
// Branding (logo) and the footer (profile popover vs. sign-in prompt) differ
// enough between the two audiences that they stay as render props here
// rather than being baked in — but the two callers must NEVER share a
// NavItem list. Each passes its own.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState } from "react";
import { currentNavLabel, isNavActive } from "@/components/shell/nav-active";
import { Menu } from "lucide-react";
import { NAV_ICONS } from "@/components/shell/icons";
import { cn } from "@/lib/utils";
import { MOTION_CLASS } from "@/lib/motion";
import type { NavItem } from "@/lib/nav";
import { NavActiveIndicator, MobileDrawer } from "@/components/shell/sidebar-overlays";

const EXPANDED_WIDTH = 224;

export interface SidebarShellProps {
  items: NavItem[];
  /** Where the logo links to when clicked. */
  logoHref: string;
  /** Full lockup shown in the fixed rail. */
  logo: React.ReactNode;
  /** Footer block (profile popover, sign-in prompt, ...). */
  footer: React.ReactNode;
  /** Optional control at the right of the mobile top bar (the student bell). */
  topBarAction?: React.ReactNode;
}

export function SidebarShell({
  items,
  logoHref,
  logo,
  footer,
  topBarAction,
}: SidebarShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const railContent = (
    <div className="flex h-full flex-col gap-1 p-2">
      <div className="-mx-2 -mt-2 flex px-3 pt-3 pb-4">
        <Link href={logoHref} className="flex w-full justify-center">
          {logo}
        </Link>
      </div>

      <nav className="mt-1 flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {items.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isNavActive(pathname, item);
          return (
            <Fragment key={item.href}>
            {item.section ? (
              <p className="label mt-3 px-2 pb-1 text-muted-foreground first:mt-0">{item.section}</p>
            ) : null}
            <Link
              href={item.href}
              {...(item.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              // Closes the mobile drawer from the click that navigates, so it
              // never covers the page you just asked for.
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-10 items-center gap-2.5 rounded-sm px-2 text-[13px] uppercase tracking-[0.08em] transition-ui hit lg:h-8",
                MOTION_CLASS.control,
                active
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {active && <NavActiveIndicator />}
              {Icon ? <Icon className="size-4 shrink-0" /> : null}
              <span className="truncate">{item.label}</span>
            </Link>
            </Fragment>
          );
        })}
      </nav>

      <div className="mt-1 border-t border-border pt-2">{footer}</div>
    </div>
  );

  return (
    <>
      {/* Mobile trigger — the rail itself is hidden below lg. Neither shell
          renders a site-wide top bar above this, so this sits at top-3 flush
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
        <Link href={logoHref} className="mx-auto flex items-center [&_img]:h-8">{logo}</Link>
        {topBarAction ?? (
          <span className="label min-w-11 truncate text-right text-muted-foreground">{currentNavLabel(pathname, items)}</span>
        )}
      </header>

      <aside
        style={{ width: EXPANDED_WIDTH }}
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

/** Exact match for the root of a shell (e.g. "/admin" or "/"); every other
 *  href matches its own subtree. */
