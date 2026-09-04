"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";

/**
 * The dark-mode toggle. `next-themes`' `setTheme` both updates the
 * `<html class>` immediately on this tab and persists the choice to
 * localStorage, which its own injected no-flash script (see
 * theme-provider.tsx) reads on the next load — no separate cookie write
 * needed (there used to be one; removed along with the server-side cookie
 * read in src/app/layout.tsx that was forcing every route dynamic).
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
  const themeLabel = isDark ? "Dark theme is on" : "Light theme is on";

  function toggle(checked: boolean) {
    setTheme(checked ? "dark" : "light");
  }

  return (
    <div className="flex items-center justify-between gap-4" data-motion="theme-state">
      <div className="flex flex-col gap-1">
        <Label htmlFor="dark-mode-toggle" className="flex items-center gap-2 text-sm font-normal text-foreground">
          <span className="t-icon-swap size-4" data-state={isDark ? "b" : "a"}>
            <Sun className="t-icon size-4" data-icon="a" />
            <Moon className="t-icon size-4" data-icon="b" />
          </span>
          Dark mode
        </Label>
        <p id="dark-mode-toggle-status" aria-live="polite" className="text-xs text-muted-foreground">{themeLabel}</p>
      </div>
      <Switch
        id="dark-mode-toggle"
        checked={isDark}
        onCheckedChange={toggle}
        disabled={!mounted}
        aria-label={`Toggle dark mode. ${themeLabel}.`}
        aria-describedby="dark-mode-toggle-status"
      />
    </div>
  );
}
