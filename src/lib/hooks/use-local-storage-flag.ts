"use client";

import { useCallback, useSyncExternalStore } from "react";

// localStorage is an external store, so it is read through useSyncExternalStore
// (an effect that calls setState would cascade a render and trips the React
// Compiler lint). The `storage` event only fires in OTHER tabs, so a local
// write notifies subscribers here directly.
const listeners = new Set<() => void>();

function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

export function readFlag(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    // Safari private mode throws on access. Losing a UI preference is not
    // worth breaking the page over: fall back to the default.
    return false;
  }
}

export function writeFlag(key: string, value: boolean) {
  try {
    window.localStorage.setItem(key, value ? "1" : "0");
  } catch {
    /* see readFlag */
  }
  for (const callback of listeners) callback();
}

/** A per-browser boolean UI preference. Server snapshot is `serverValue`
 *  (default `false`), so the markup matches on hydration and the stored value
 *  swaps in afterwards. */
export function useLocalStorageFlag(key: string, serverValue = false): [boolean, (next: boolean) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => readFlag(key),
    () => serverValue,
  );
  const set = useCallback((next: boolean) => writeFlag(key, next), [key]);
  return [value, set];
}
