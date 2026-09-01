/**
 * Shared UI copy for any HoursEntry with historical: true (see
 * src/lib/types.ts) — every render site (hours-sheet.tsx,
 * student-hours-panel.tsx, historical-badge.tsx, (site)/me/page.tsx) uses this
 * exact string so a historical row never blends in with one earned live.
 *
 * It lives here rather than beside the seed data it describes because those
 * render sites are client components: importing it from ./roster.ts pulled
 * 1,200 lines of real roster and hours rows into the browser bundle for the
 * sake of one string.
 */
export const HISTORICAL_HOURS_LABEL = "Historical — imported from the Aug 2026 district export";
