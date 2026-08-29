// Shared by the login server actions and the login page: the only place
// that decides whether a `next`/`return` param is safe to redirect to.
// `//evil.com` is browser-parsed as protocol-relative (same as
// `https://evil.com`), so a same-origin check needs more than
// startsWith("/") — it must also reject a second leading slash.

import type { Role } from "../types";

export function safeNextPath(next: string | null | undefined): string | null {
  if (!next) return null;
  // Browsers normalize backslash to forward slash in http(s) URLs, so
  // `/\evil.example` is fetched as `//evil.example` — protocol-relative, and
  // therefore off-site — even though it passes a startsWith("//") check.
  if (next.includes("\\")) return null;
  // A raw CR/LF or control character in a Location header is a header
  // injection primitive; nothing legitimate needs one in a path.
  if (/[\u0000-\u001f\u007f]/.test(next)) return null;
  if (!next.startsWith("/") || next.startsWith("//")) return null;
  return next;
}

/** Where someone lands with no `next` param. Staff share the admin shell
 *  with admins — the super-admin panels inside it are gated separately.
 *  Staff/admin default straight into Gatsby (not the plain dashboard) per
 *  Josh's live-UI feedback wave — judgment call: he said "Gatsby as default
 *  landing view" without naming which roles, so this only repoints the
 *  staff/admin home; students still land on "/". */
export function roleHomePath(role: Role): "/admin/gatsby" | "/" {
  return role === "student" ? "/" : "/admin/gatsby";
}

/**
 * The single place that turns a `next` param + a session into a redirect
 * target. A same-origin `next` isn't enough on its own: `/admin` is
 * same-origin but off-limits to a student, and admin/layout.tsx bounces
 * anyone without staff access back to `/login?next=/admin` — so blindly honoring
 * `next` here would loop the two redirects against each other forever
 * (caught live: a signed-in student hitting any /admin/* URL got
 * ERR_TOO_MANY_REDIRECTS). Used both for already-signed-in visitors to
 * /login and for the post sign-in/register redirect.
 */
export function resolveRedirect(next: string | null | undefined, role: Role): string {
  const safe = safeNextPath(next);
  if (safe && (role !== "student" || !safe.startsWith("/admin"))) return safe;
  return roleHomePath(role);
}
