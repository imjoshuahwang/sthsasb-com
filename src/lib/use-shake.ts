"use client";

import { useCallback, useRef } from "react";

/** Replays the `.t-shake` CSS animation (see globals.css) on demand — form
 *  validation feedback, "this is wrong" moments. Removing the class, forcing
 *  a reflow, then re-adding it is what lets the animation restart on every
 *  call instead of only firing once per mount. */
export function useShake<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  const shake = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.classList.remove("t-shake");
    void el.offsetWidth;
    el.classList.add("t-shake");
  }, []);

  return { ref, shake };
}
