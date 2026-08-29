/** Cookie the dark-mode toggle writes to and the root layout reads
 *  server-side to pick the first-paint `<html>` class. A cookie (not
 *  localStorage, which is what next-themes uses by default) is the only way
 *  a server component can know the preference before it ever renders —
 *  localStorage doesn't exist yet on the server, so an SSR page has no way
 *  to read it and the class would flip after hydration instead of arriving
 *  correct on the first paint. */
export const THEME_COOKIE = "asb_theme";

export type Theme = "light" | "dark";

export function parseThemeCookie(value: string | undefined): Theme {
  return value === "dark" ? "dark" : "light";
}
