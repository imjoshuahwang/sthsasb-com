"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";

/**
 * Thin wrapper around next-themes, the theme library this app already
 * depended on (see src/components/ui/sonner.tsx, which has called
 * `useTheme()` from it since before dark mode existed — that hook has been
 * silently falling back to its "system" default this whole time because
 * nothing ever rendered a provider). This is that provider.
 *
 * Binary light/dark only — no "system" option. `enableSystem={false}` keeps
 * next-themes from also watching prefers-color-scheme, which would let a
 * second signal (OS setting) override the toggle a person just clicked.
 *
 * `defaultTheme` comes from the `asb_theme` cookie, read server-side in
 * src/app/layout.tsx and used to set the initial `<html class>` too — so
 * the very first paint already has the right class and this provider is
 * just picking up a value that already matches the DOM, not deciding it
 * client-side after the fact (which is what causes the classic dark-mode
 * flash on reload).
 */
export function ThemeProvider({
  children,
  defaultTheme,
}: {
  children: React.ReactNode;
  defaultTheme: "light" | "dark";
}) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme={defaultTheme}
      enableSystem={false}
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
