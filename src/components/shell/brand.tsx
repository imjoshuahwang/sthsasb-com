import { cn } from "@/lib/utils";

/**
 * The Gatsby brand marks, in one place.
 *
 * Both are live text set in `font-display` (Futura where installed, Jost
 * elsewhere), so they follow the --meadow-light token and need no raster
 * asset or dark-mode inversion. `priority` is accepted for call-site
 * compatibility with the old PNG versions and ignored.
 */

/** Full wordmark: "GATSBY". For expanded sidebars and headers. */
export function GatsbyWordmark({
  className,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <span
      role="img"
      aria-label="Gatsby"
      className={cn(
        "font-display inline-block max-w-full whitespace-nowrap font-medium uppercase leading-none tracking-[0.18em] text-(--meadow-light)",
        className,
      )}
    >
      <span aria-hidden="true">Gatsby</span>
    </span>
  );
}

/** Single-letter glyph. For collapsed rails and the FAB. */
export function GatsbyMark({
  className,
}: {
  className?: string;
  priority?: boolean;
}) {
  return (
    <span
      role="img"
      aria-label="Gatsby"
      className={cn(
        "font-display inline-flex items-center justify-center font-medium uppercase leading-none text-(--meadow-light)",
        className,
      )}
    >
      <span aria-hidden="true">G</span>
    </span>
  );
}
