"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Maximize2, Sparkles, X } from "lucide-react";
import { GatsbyConsole } from "@/components/gatsby/gatsby-console";
import type { SessionUser } from "@/lib/types";

/**
 * Gatsby as a side panel: always one keystroke away (⌘J) from every screen,
 * never sitting on top of the page as a floating bubble. It's the same console
 * as the /gatsby tab — the panel is for "while I'm in the middle of something",
 * the tab is for "I don't know where to start".
 */
export function GatsbyPanel({ session }: { session: SessionUser | null }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // ⌘G doubles as the trigger — Chrome's own "find next" only fires with
      // no other modal open and is easy to live without inside the app shell,
      // same tradeoff the existing ⌘J (browser downloads) already makes.
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === "j" || e.key.toLowerCase() === "g")) {
        e.preventDefault();
        setOpen((o) => !o);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!session) return null;

  return (
    <>
      <button
        data-gatsby-launcher
        type="button"
        onClick={() => setOpen(true)}
        title="Ask Gatsby  ⌘G"
        aria-label="Ask Gatsby"
        // Rests as a 36px circle and grows into the labelled pill on hover or
        // keyboard focus. It used to sit there at full width permanently, which
        // meant a black pill parked on top of the bottom-right corner of every
        // page — it was covering the date column of the last row of the hours
        // history and the last signup on the roster. A launcher that hides the
        // data is worse than one you have to hover to read.
        //
        // The 0fr → 1fr grid track is what animates: it interpolates to the
        // label's own width, which `width: auto` can't do.
        className="group fixed bottom-4 right-4 z-40 flex h-9 items-center rounded-full bg-foreground px-2.5 text-sm font-medium text-background shadow-md transition-transform active:scale-[0.98]"
      >
        <Sparkles className="size-4 shrink-0" />
        <span className="grid grid-cols-[0fr] overflow-hidden transition-[grid-template-columns] duration-200 ease-out group-hover:grid-cols-[1fr] group-focus-visible:grid-cols-[1fr]">
          <span className="flex min-w-0 items-center gap-2 whitespace-nowrap pl-2">
            Gatsby
            <kbd className="rounded border border-background/25 px-1 font-mono text-[10px] opacity-70">⌘G</kbd>
          </span>
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-50 bg-foreground/10"
            />
            <motion.aside
              role="dialog"
              aria-label="Gatsby"
              initial={{ x: 400 }} animate={{ x: 0 }} exit={{ x: 400 }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[380px] flex-col border-l border-border bg-background shadow-md"
            >
              <div className="flex h-12 shrink-0 items-center justify-between border-b border-border px-3">
                <span className="flex items-center gap-2 text-sm font-medium tracking-tight text-foreground">
                  <Sparkles className="size-4" /> Gatsby
                </span>
                <div className="flex items-center gap-1">
                  <Link
                    href="/gatsby"
                    onClick={() => setOpen(false)}
                    title="Open the full tab"
                    className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Maximize2 className="size-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Close Gatsby"
                    className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-3">
                <GatsbyConsole role={session.role} compact onNavigate={() => setOpen(false)} />
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
