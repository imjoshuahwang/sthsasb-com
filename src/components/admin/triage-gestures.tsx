"use client";

import { useSyncExternalStore } from "react";
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon, KeyboardIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The gestures the deck answers to, spelled out beside it — the deck itself
 *  only has room for one line of hint under the card. */
const GESTURES = [
  { icon: ArrowRightIcon, label: "Confirm", hint: "swipe right, or click the card" },
  { icon: ArrowLeftIcon, label: "Dismiss", hint: "swipe left, or right-click" },
  { icon: ArrowUpIcon, label: "Snooze", hint: "comes back tomorrow" },
  { icon: ArrowDownIcon, label: "Skip", hint: "back of today's queue" },
];

/**
 * A keyboard/gesture legend is useful the first week and clutter forever
 * after, so it can be dismissed — and stays dismissed across reloads and
 * sessions. The preference is stored in localStorage, NOT on the account:
 * it is a per-browser UI choice with no meaning to any other surface, and it
 * does not deserve a database column, a migration, or a server round-trip.
 *
 * /admin/triage is a server component (`export const dynamic = "force-dynamic"`),
 * which is why the legend had to move into a client component to read that
 * preference at all.
 */
const STORAGE_KEY = "asb:admin:triage-gestures-hidden";

// localStorage is an external store, so it is read through
// useSyncExternalStore rather than an effect that calls setState (which the
// React Compiler lint rejects, and which would cascade a render). The `storage`
// event only fires in OTHER tabs, so a local write notifies subscribers here
// directly — the same shape admin-experience.tsx uses for demo mode.
const listeners = new Set<() => void>();

function subscribeToStorage(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function readHidden(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    // Safari private mode throws on localStorage access. Losing a UI
    // preference is not worth breaking triage over — fall back to the default.
    return false;
  }
}

export function TriageGestures({ children }: { children: React.ReactNode }) {
  // Hydration: the server has no localStorage, so the server snapshot is the
  // default (legend shown). React renders that first on the client too, which
  // is why the markup matches, and only then swaps in the stored preference.
  const hidden = useSyncExternalStore(subscribeToStorage, readHidden, () => false);

  function persist(next: boolean) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* see readHidden */
    }
    for (const callback of listeners) callback();
  }

  if (hidden) {
    // Dismissed: the deck takes the whole row rather than leaving a dead 16rem
    // column, and the way back is one small labelled button.
    return (
      <div className="flex flex-col gap-3">
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={() => persist(false)}>
            <KeyboardIcon aria-hidden />
            Show gestures
          </Button>
        </div>
        {children}
      </div>
    );
  }

  return (
    // The deck takes the width it needs and the legend fills the rest of the
    // row, instead of a narrow centred column with dead gutters either side.
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
      {children}

      <aside className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Gestures</h2>
          {/* A bare X has no accessible name, so the icon is hidden from the
              tree and the button carries the label itself. */}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Hide gestures"
            title="Hide gestures"
            onClick={() => persist(true)}
          >
            <XIcon aria-hidden />
          </Button>
        </div>
        <ul className="flex flex-col divide-y divide-border">
          {GESTURES.map(({ icon: Icon, label, hint }) => (
            <li key={label} className="flex items-start gap-2.5 px-4 py-2.5">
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
