import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * The Gatsby brand marks, in one place.
 *
 * Before this file there were four hand-copied renderings of the brand: a raw
 * `<Image>` in the admin sidebar plus three `STHS <span>ASB</span>` text
 * blocks (student sidebar, login layout header, login card title). They drifted
 * — different sizes, different weights, and only one of them survived dark
 * mode. Everything imports from here now.
 *
 * ── Honest note on the asset ────────────────────────────────────────────────
 * These are PNGs, not SVGs, so they CANNOT recolor via `currentColor`. There
 * is no vector source for the logo in this repo (`public/*.svg` are the stock
 * Next.js starter icons), and the wordmark is set in a licensed geometric
 * typeface that can't be honestly hand-traced. The stopgap is
 * `className="dark:invert"`: both files are pure black artwork on a fully
 * transparent background, so inverting flips the glyphs black→white and
 * leaves the transparency untouched — which is exactly right on this app's
 * near-black dark surface, and is why it does not produce the grey box that
 * inverting a white-matted logo would.
 *
 * If a real SVG of the mark ever arrives, swap the `<Image>` for an inline
 * `<svg fill="currentColor">` here and every call site inherits it for free.
 * Until then this is a documented stopgap, not a vector logo.
 *
 * `public/gatsby-mark.png` is the "C + dot" glyph cropped out of
 * `public/gatsby-logo.png` and padded to a square canvas, so it can sit
 * centered in the 56px collapsed rail without the wordmark shrinking to
 * illegibility.
 */

/** Full lockup: mark + "Gatsby" wordmark. For expanded sidebars and headers. */
export function GatsbyWordmark({
  className,
  priority = false,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/gatsby-logo.png"
      alt="Gatsby"
      width={300}
      height={101}
      priority={priority}
      className={cn("max-w-full object-contain dark:invert", className)}
    />
  );
}

/** Square glyph only. For collapsed rails, favicons-in-page, and the FAB. */
export function GatsbyMark({
  className,
  priority = false,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src="/gatsby-mark.png"
      alt="Gatsby"
      width={348}
      height={348}
      priority={priority}
      className={cn("object-contain dark:invert", className)}
    />
  );
}
