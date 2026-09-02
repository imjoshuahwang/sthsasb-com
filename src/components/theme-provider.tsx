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
 * No `defaultTheme` prop wired to a server-read cookie anymore (see
 * src/app/layout.tsx's comment — that cookie read forced every route in the
 * app to render dynamically). next-themes' own no-flash mechanism doesn't
 * need one: it stores the preference in localStorage and injects a blocking
 * inline `<script>` before hydration that reads it and sets the `<html>`
 * class before first paint, which `suppressHydrationWarning` on `<html>`
 * (in layout.tsx) exists to allow. `defaultTheme="light"` here is only the
 * fallback for a first-ever visit with nothing in localStorage yet.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem={false}
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
