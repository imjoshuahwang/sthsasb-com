// Session contract. The only source of truth is the signed asb_session
// cookie (see ./session.ts) — no page may read cookies directly, always go
// through getSession() here.
//
// The cookie carries identity (email + name) and nothing else. Role is
// DERIVED from the email on every read, never stored in the cookie: adding
// someone to ADMIN_EMAILS or flipping a domain takes effect on their next
// request instead of stranding every outstanding cookie with a stale role.

import { cache } from "react";
import { cookies } from "next/headers";
import { db } from "../data";
import type { Role, SessionUser } from "../types";
import { isAdminEmail } from "../students";
import { SESSION_COOKIE, verifySessionCookie } from "./session";

// Keep the established auth-module imports working while allowing pure data
// code to use the same classification without pulling in next/headers.
export { adminEmails, isAdminEmail } from "../students";

/** A domain env var that is present but empty is a misconfiguration, not a
 *  declaration that "" is a valid domain. `?? default` alone would not catch
 *  it: `ALLOWED_STUDENT_DOMAIN=` reads back as "", not undefined, and an
 *  empty allowed-domain matches the empty domain of a malformed address. */
function configuredDomain(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim().toLowerCase();
  return trimmed ? trimmed : fallback;
}

export function allowedStudentDomain(): string {
  return configuredDomain(process.env.ALLOWED_STUDENT_DOMAIN, "students.esuhsd.org");
}

/** The district's adult domain. Students live on a subdomain of it
 *  (students.esuhsd.org), so the student check must always run first. */
export function staffDomain(): string {
  return configuredDomain(process.env.ALLOWED_STAFF_DOMAIN, "esuhsd.org");
}

/**
 * Deliberately strict, and the gate every domain check runs behind: exactly
 * one @, no whitespace, a non-empty local part, and a domain with a dot in
 * it. Without it, `a@b@students.esuhsd.org` reads as the student domain under
 * a last-@ split, and a bare `attacker@` has the empty domain.
 */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isWellFormedEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return normalized.length <= 254 && EMAIL_SHAPE.test(normalized);
}

function domainOf(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!isWellFormedEmail(normalized)) return "";
  return normalized.slice(normalized.indexOf("@") + 1);
}

export function isStudentDomainEmail(email: string): boolean {
  const domain = domainOf(email);
  return domain !== "" && domain === allowedStudentDomain();
}

/** True for adult district addresses only — students.esuhsd.org is excluded
 *  even though it is a subdomain of esuhsd.org. */
export function isStaffDomainEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const domain = domainOf(normalized);
  return domain !== "" && domain === staffDomain() && !isStudentDomainEmail(normalized);
}

/**
 * The single place role is decided. Order matters: ADMIN_EMAILS wins outright
 * (Josh's gmail is in the list and matches no district domain), then the
 * student domain, then any remaining adult district address. Anything else
 * fails closed with null — an unknown address is never quietly a student.
 */
export function deriveRole(email: string): Role | null {
  const normalized = email.trim().toLowerCase();
  if (isAdminEmail(normalized)) return "admin";
  if (isStudentDomainEmail(normalized)) return "student";
  if (isStaffDomainEmail(normalized)) return "staff";
  return null;
}

export function sessionUserFor(
  identity: { email: string; name: string; profileComplete?: boolean | undefined },
): SessionUser | null {
  const role = deriveRole(identity.email);
  if (!role) return null;
  return {
    email: identity.email,
    name: identity.name,
    role,
    isAdmin: role === "admin",
    isStaff: role === "admin" || role === "staff",
    // Staff/admin never have a StudentProfile, so "complete" is trivially
    // true for them — only students carry the cookie's real tri-state value.
    profileComplete: role === "student" ? identity.profileComplete : true,
  };
}

/**
 * P0-4 fix: a stolen session cookie must not survive a password reset or
 * account deactivation for the rest of its 30-day life.
 * `identity.sessionGeneration` (present only
 * on a v3 cookie — see session.ts) is the counter that was current on the
 * account at mint time; if the account's counter has since moved past it
 * (bumped by `setAccountPassword()` on every password change), the cookie
 * is stale and gets rejected here even though its signature and expiry both
 * still check out. Cookies minted before this fix (v1/v2, no generation)
 * cannot prove that they predate the latest reset, so secure reads reject
 * them and require one fresh sign-in rather than perpetuating the bypass.
 *
 * Wrapped in React's `cache()` so the signature-verification work (and, for
 * v3 cookies, the generation-check DB read) happens once per request instead
 * of once per caller — the admin layout, the page inside it, and any server
 * action it triggers all ask for the session on the same request. cache() is
 * per-request, not cross-request — a new request always re-verifies, so a
 * signed-out, role-changed, or password-reset user is never served a stale
 * session.
 */
export const getSession = cache(async function getSession(): Promise<
  (SessionUser & { sessionGeneration: number }) | null
> {
  const jar = await cookies();
  const identity = verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (!identity) return null;
  if (identity.sessionGeneration === undefined) return null;

  // This is the secure account-state check; Proxy intentionally remains an
  // optimistic cookie-only prefilter. Checking every session also closes the
  // deactivation bypass. React cache keeps it to one read per request even
  // when a layout, page, and action all ask for the session.
  const account = await db.getAccount(identity.email);
  if (!account || account.status !== "active") return null;
  if (account.sessionGeneration !== identity.sessionGeneration) {
    return null;
  }

  const user = sessionUserFor(identity);
  if (!user) return null; // no role for this address: treat as signed out
  return { ...user, sessionGeneration: account.sessionGeneration };
});
