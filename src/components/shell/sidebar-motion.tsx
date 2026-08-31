"use client";

// The motion-dependent pieces of the sidebar shells, split out of
// sidebar.tsx and sidebar-shell.tsx so `motion/react` only loads for people
// who actually see something animate. Both callers pull this in via
// next/dynamic with ssr:false, which lets webpack put `motion/react` in its
// own chunk instead of the shared/critical JS every page — including ones
// with no animated element — pays for on first load.
//
// Three animations live here:
//   1. The active-nav-item indicator (`layoutId` shared per shell so the bar
//      slides between rows instead of popping).
//   2. The mobile drawer's slide in/out.
//   3. (sidebar-shell.tsx only) the desktop rail's collapse/expand width tween.
// AnimatePresence wraps the drawer for its enter/exit transition.

import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import type { ReactNode } from "react";

/** Spring, not a fade: the rail should feel like it's being pushed, not dissolved. */
export const SPRING = { type: "spring", stiffness: 300, damping: 25 } as const;

export function NavActiveIndicator({ layoutId }: { layoutId: string }) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={SPRING}
      className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-foreground"
    />
  );
}

export interface DesktopRailProps {
  collapsed: boolean;
  collapsedWidth: number;
  expandedWidth: number;
  children: ReactNode;
}

/** The persistent desktop rail, animating its width on collapse/expand. */
export function DesktopRail({ collapsed, collapsedWidth, expandedWidth, children }: DesktopRailProps) {
  return (
    <motion.aside
      animate={{ width: collapsed ? collapsedWidth : expandedWidth }}
      transition={SPRING}
      className="sticky top-0 hidden h-dvh shrink-0 border-r border-border bg-sidebar lg:block"
    >
      {children}
    </motion.aside>
  );
}

export interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** The mobile nav drawer: scrim fade-in/out plus the rail sliding in from the left. */
export function MobileDrawer({ open, onClose, children }: MobileDrawerProps) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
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
              onClick={onClose}
              aria-label="Close navigation"
              className="absolute right-2 top-2 z-10 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
            {children}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
