"use client";

import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, KeyboardIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useHoverCapable } from "@/lib/hooks/use-hover-capable";
import { useLocalStorageFlag } from "@/lib/hooks/use-local-storage-flag";

/** The gestures the deck answers to, spelled out beside it. Wording follows
 *  the device: a phone has no right-click or arrow keys, so it says "tap". */
export function gestureHints(canHover: boolean) {
  return [
    { icon: ArrowRightIcon, label: "Confirm", hint: canHover ? "swipe right, or click the card" : "swipe right, or tap the card" },
    { icon: ArrowLeftIcon, label: "Dismiss", hint: canHover ? "swipe left, or right-click" : "swipe left, or tap Dismiss" },
    { icon: ArrowUpIcon, label: "Snooze", hint: "swipe up, comes back tomorrow" },
    { icon: ArrowDownIcon, label: "Skip", hint: "swipe down, back of today's queue" },
  ];
}

/**
 * The legend is useful the first week and clutter forever after, so it can be
 * dismissed and stays dismissed. The preference lives in localStorage, not on
 * the account: a per-browser UI choice does not deserve a column or a round-trip.
 */
const STORAGE_KEY = "asb:admin:triage-gestures-hidden";

export function TriageGestures({ children }: { children: React.ReactNode }) {
  const [hidden, setHidden] = useLocalStorageFlag(STORAGE_KEY);
  const canHover = useHoverCapable();

  if (hidden) {
    return (
      <div className="flex flex-col gap-3">
        <div className="flex justify-end">
          <Button variant="outline" className="min-h-11 px-3" onClick={() => setHidden(false)}>
            <KeyboardIcon aria-hidden />
            Show gestures
          </Button>
        </div>
        {children}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
      {children}

      {/* Flat: a hairline-ruled list, no card around it. */}
      <aside className="flex flex-col border-t border-border">
        <div className="flex items-center justify-between gap-2 py-2">
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Gestures</h2>
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label="Hide gestures"
            title="Hide gestures"
            onClick={() => setHidden(true)}
          >
            <XIcon aria-hidden />
          </Button>
        </div>
        <ul className="flex flex-col divide-y divide-border border-t border-border">
          {gestureHints(canHover).map(({ icon: Icon, label, hint }) => (
            <li key={label} className="flex items-start gap-2.5 py-2.5">
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0">
                <span className="block text-sm text-foreground">{label}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
