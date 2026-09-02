"use client";

// Pure-CSS chrome shared by both sidebar shells (admin's sidebar.tsx and the
// public/student SidebarShell) — replaces what used to be built on
// motion/react. See the red-team audit's JS-budget finding: framer-motion
// doesn't tree-shake, so importing it for even these small animations cost
// every page with a sidebar ~43KB gzipped, on top of every route that ever
// mounted it paying to fetch and parse the whole animation+gesture engine.
//
// The mobile drawer is built on @base-ui/react's Dialog primitive (already a
// dependency, already used the same way by src/components/ui/dialog.tsx) —
// it solves "keep the node mounted through its exit animation" (the actual
// hard part AnimatePresence handled before) for free, via `data-open`/
// `data-closed` attributes that tw-animate-css's `animate-in`/`animate-out`
// utilities key off. It also adds a real focus trap, Escape-to-close, and
// scroll-lock, none of which the old implementation had — see sidebar.tsx's
// and sidebar-shell.tsx's removed manual `document.body.style.overflow`
// hack.
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import type { ReactNode } from "react";

/** The active-nav-item indicator. framer-motion's `layoutId` used to glide
 *  this between rows as navigation changed which item is active; a plain
 *  fade-in is the CSS-only equivalent — same "this one just became current"
 *  read, without a position-tracking JS library for a 2px bar. */
export function NavActiveIndicator() {
  return (
    <span
      aria-hidden
      className="animate-in fade-in absolute inset-y-1 left-0 w-0.5 rounded-full bg-foreground duration-150"
    />
  );
}

export interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** The mobile nav drawer: scrim fade-in/out plus the rail sliding in from
 *  the left, both via tw-animate-css keyed off Base UI's own open/closed
 *  state — no framer-motion AnimatePresence needed to keep the drawer
 *  mounted for its exit transition. */
export function MobileDrawer({ open, onClose, children }: MobileDrawerProps) {
  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-foreground/20 duration-150 lg:hidden data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        <DialogPrimitive.Popup
          aria-label="Navigation"
          className="fixed inset-y-0 left-0 z-50 w-[224px] border-r border-border bg-sidebar outline-none duration-200 ease-out lg:hidden data-open:animate-in data-open:slide-in-from-left data-closed:animate-out data-closed:slide-out-to-left"
        >
          <DialogPrimitive.Close
            aria-label="Close navigation"
            className="absolute right-2 top-2 z-10 flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </DialogPrimitive.Close>
          {children}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
