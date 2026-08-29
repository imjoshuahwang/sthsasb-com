"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { THEME_COOKIE } from "@/lib/theme";

/**
 * The dark-mode toggle. Flips two things on click, kept deliberately
 * duplicate rather than one deriving from the other:
 *  - next-themes' `setTheme`, which updates the `<html class>` immediately
 *    on this tab (and every other open tab, via next-themes' storage-event
 *    listener) — this is what actually repaints the page.
 *  - the `asb_theme` cookie, which is what src/app/layout.tsx reads on the
 *    *next* full page load (a hard refresh, or opening a new tab) to render
 *    the right class from the very first byte instead of flashing light
 *    and then flipping to dark once JS runs.
 * Neither alone is enough: next-themes-only would flash on reload (nothing
 * server-side would know), cookie-only would need a full navigation to see
 * the toggle take effect.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  // Server and client agree on the *class* (both read the same cookie), but
  // this component still can't render a value tied to `resolvedTheme` until
  // after mount — next-themes' own context starts undefined on the client
  // for one tick before its effect runs, which would mismatch whatever the
  // server sent. `useSyncExternalStore` (rather than a `useState` +
  // `useEffect` pair, which the react-hooks lint rule flags as a
  // set-state-in-effect footgun) reports `false` for the server snapshot and
  // `true` once actually running on the client, so the placeholder below
  // renders for exactly that one tick without faking a checked state.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

  const isDark = mounted && resolvedTheme === "dark";

  function toggle(checked: boolean) {
    const next = checked ? "dark" : "light";
    setTheme(next);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor="dark-mode-toggle" className="flex items-center gap-2 text-sm font-normal text-foreground">
        {isDark ? <Moon className="size-4" /> : <Sun className="size-4" />}
        Dark mode
      </Label>
      <Switch
        id="dark-mode-toggle"
        checked={isDark}
        onCheckedChange={toggle}
        disabled={!mounted}
        aria-label="Toggle dark mode"
      />
    </div>
  );
}
