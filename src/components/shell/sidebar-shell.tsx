"use client";

// Shared chrome for the student sidebar: a fixed desktop rail, mobile drawer,
// and nav-item list.
// Branding (logo) and the footer (profile popover vs. sign-in prompt) differ
// enough between the two audiences that they stay as render props here
// rather than being baked in — but the two callers must NEVER share a
// NavItem list. Each passes its own.

import Link from "next/link";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu } from "lucide-react";
import { NAV_ICONS } from "@/components/shell/icons";
import { cn } from "@/lib/utils";
import type { NavItem } from "@/lib/nav";

const EXPANDED_WIDTH = 224;

// `motion/react` only ships to people who actually see the animation — see
// src/components/shell/sidebar-motion.tsx. ssr:false because these are
// client-only animations with nothing to prerender.
const NavActiveIndicator = dynamic(
  () => import("@/components/shell/sidebar-motion").then((mod) => mod.NavActiveIndicator),
  { ssr: false },
);
// Unlike the two below, the desktop rail is always-visible (not decorative,
// not conditionally mounted), so it keeps prerendering (ssr default: true) —
// only the mobile drawer and active-indicator overlay skip SSR, since
// neither has anything to show in the initial server HTML anyway (the
// drawer starts closed; the indicator only appears once an item is active
// after hydration reads the pathname).
const DesktopRail = dynamic(
  () => import("@/components/shell/sidebar-motion").then((mod) => mod.DesktopRail),
);
const MobileDrawer = dynamic(
  () => import("@/components/shell/sidebar-motion").then((mod) => mod.MobileDrawer),
  { ssr: false },
);

export interface SidebarShellProps {
  items: NavItem[];
  /** Where the logo links to when clicked. */
  logoHref: string;
  /** Full lockup shown in the fixed rail. */
  logo: React.ReactNode;
  /** `motion.span layoutId` for the active-item indicator — must differ
   *  between shells so two mounted sidebars never share a layout animation. */
  activeIndicatorId: string;
  /** Footer block (profile popover, sign-in prompt, ...). */
  footer: React.ReactNode;
}

export function SidebarShell({
  items,
  logoHref,
  logo,
  activeIndicatorId,
  footer,
}: SidebarShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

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
      <div className="-mx-2 -mt-2 flex px-3 pt-3 pb-4">
        <Link href={logoHref} className="flex w-full justify-center">
          {logo}
        </Link>
      </div>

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
              aria-current={active ? "page" : undefined}
              className={cn(
                "group relative flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors",
                active
                  ? "bg-foreground/[0.06] font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {active && <NavActiveIndicator layoutId={activeIndicatorId} />}
              {Icon ? <Icon className="size-4 shrink-0" /> : null}
              <span className="truncate">{item.label}</span>
            </Link>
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
      <button
        type="button"
        onClick={() => setMobileOpen(true)}
        aria-label="Open navigation"
        className="fixed left-3 top-3 z-40 flex size-9 items-center justify-center rounded-md bg-background text-foreground ring-1 ring-border shadow-sm lg:hidden"
      >
        <Menu className="size-4" />
      </button>

      <DesktopRail collapsed={false} collapsedWidth={EXPANDED_WIDTH} expandedWidth={EXPANDED_WIDTH}>
        {railContent}
      </DesktopRail>

      <MobileDrawer open={mobileOpen} onClose={() => setMobileOpen(false)}>
        {railContent}
      </MobileDrawer>
    </>
  );
}

/** Exact match for the root of a shell (e.g. "/admin" or "/"); every other
 *  href matches its own subtree. */
function isActive(pathname: string, href: string): boolean {
  if (href === "/admin" || href === "/") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
