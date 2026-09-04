"use client";

import { useCallback, useRef } from "react";
import { MOTION_CLASS } from "@/lib/motion";

/**
 * Saves the currently focused trigger before a dialog, expansion, or other
 * transient UI opens, then restores it after that UI closes.  Base UI already
 * restores focus for its own dialogs; this helper is for feature-owned
 * disclosures and custom overlays that do not have that behavior built in.
 */
export function useFocusReturn<T extends HTMLElement>() {
  const triggerRef = useRef<T | null>(null);

  const captureFocus = useCallback(() => {
    const active = document.activeElement;
    triggerRef.current = active instanceof HTMLElement ? (active as T) : null;
  }, []);

  const restoreFocus = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || !trigger.isConnected) return;

    requestAnimationFrame(() => {
      trigger.focus({ preventScroll: true });
      trigger.classList.add(MOTION_CLASS.focusReturn);
      trigger.addEventListener(
        "animationend",
        () => trigger.classList.remove(MOTION_CLASS.focusReturn),
        { once: true },
      );
    });
  }, []);

  return { captureFocus, restoreFocus, triggerRef };
}
