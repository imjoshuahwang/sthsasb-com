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
 *
 *  This briefly pointed staff at /admin/gatsby ("Gatsby as default landing
 *  view"). Reverted 2026-08-30: the assistant is parked, and signing in onto
 *  a page that is no longer in the nav would strand people somewhere they
 *  can't navigate back to. Staff land on the dashboard; students on "/". */
export function roleHomePath(role: Role): "/admin" | "/" {
  return role === "student" ? "/" : "/admin";
}

/** True only for the staff/admin application, including a query on /admin. */
function isAdminPath(path: string): boolean {
  return path === "/admin" || path.startsWith("/admin/") || path.startsWith("/admin?");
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
  if (!safe) return roleHomePath(role);

  // `next` means "resume the route this person was trying to reach", not
  // "reuse the previous visitor's surface". A staff member can reach /login
  // from a public/student page (for example, an opportunity's Sign Up button),
  // but sending them back to /me or /clubs/form after authentication makes it
  // look like their role was lost. Staff/admin accounts resume only admin
  // routes; students can resume every non-admin route.
  if (role === "student") return isAdminPath(safe) ? roleHomePath(role) : safe;
  if (isAdminPath(safe)) return safe;
  return roleHomePath(role);
}
