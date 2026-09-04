/**
 * The one public contract for the CSS-first motion system.  Components should
 * use these names instead of inventing duration/easing utilities so a later
 * reduced-motion or timing change stays centralized in globals.css.
 *
 * Values mirror CSS custom properties because React cannot consume CSS timing
 * tokens reliably during SSR.  The classes intentionally describe feedback,
 * not a particular screen, so feature owners can opt in without sharing
 * implementation state or adding an animation runtime.
 */
export const MOTION = {
  duration: {
    quick: 120,
    control: 160,
    feedback: 220,
    route: 240,
  },
  easing: {
    standard: "cubic-bezier(0.2, 0, 0, 1)",
    enter: "cubic-bezier(0.16, 1, 0.3, 1)",
  },
} as const;

export const MOTION_CLASS = {
  // M01–M10: shell
  routeContent: "motion-route-content",
  skeleton: "motion-skeleton",
  contentReady: "motion-content-ready",
  navActive: "motion-nav-active",
  control: "motion-control",
  press: "motion-press",
  drawerBackdrop: "motion-drawer-backdrop",
  drawerPanel: "motion-drawer-panel",
  menuButton: "motion-menu-button",
  profileMenu: "motion-profile-menu",
  tabIndicator: "motion-tab-indicator",
  themeIcon: "motion-theme-icon",

  // M11–M50: generic, opt-in primitives for feature-owned surfaces.
  reveal: "motion-reveal",
  selected: "motion-selected",
  row: "motion-row",
  details: "motion-details",
  status: "motion-status",
  empty: "motion-empty",
  tooltip: "motion-tooltip",
  dialogOverlay: "motion-dialog-overlay",
  dialogContent: "motion-dialog-content",
  toast: "motion-toast",
  popover: "motion-popover",
  focusReturn: "motion-focus-return",
} as const;

export type MotionClassName = (typeof MOTION_CLASS)[keyof typeof MOTION_CLASS];
