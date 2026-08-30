"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GatsbyMark } from "@/components/shell/brand";

/**
 * Persistent shortcut to the Gatsby chat, floating bottom-right on every
 * /admin/* page.
 *
 * Mounted in AdminShell only — Gatsby is staff-facing and must never appear in
 * the student shell. Hides itself on /admin/gatsby, where it would link to the
 * page you are already reading and sit on top of the composer.
 *
 * The circular badge that used to occupy this corner in Josh's screenshots was
 * the Next.js dev-tools indicator, not app UI; `devIndicators: false` in
 * next.config.ts turns that off so the two don't collide in development.
 *
 * `g g` (see ADMIN_HOTKEYS in src/lib/nav.ts) does the same thing from the
 * keyboard — the title advertises it rather than hiding it in Settings.
 */
export function GatsbyFab() {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin/gatsby")) return null;

  return (
    <Link
      href="/admin/gatsby"
      aria-label="Open Gatsby"
      title="Open Gatsby (g then g)"
      className="fixed bottom-5 right-5 z-40 flex size-12 items-center justify-center rounded-full border border-border bg-card shadow-md transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95"
    >
      <GatsbyMark className="size-6" />
    </Link>
  );
}
