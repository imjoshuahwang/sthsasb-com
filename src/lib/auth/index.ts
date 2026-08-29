// Session contract. The only source of truth is the signed asb_session
// cookie (see ./session.ts) — no page may read cookies directly, always go
// through getSession() here.
//
// The cookie carries identity (email + name) and nothing else. Role is
// DERIVED from the email on every read, never stored in the cookie: adding
// someone to ADMIN_EMAILS or flipping a domain takes effect on their next
// request instead of stranding every outstanding cookie with a stale role.

import { cookies } from "next/headers";
import type { Role, SessionUser } from "../types";
import { SESSION_COOKIE, verifySessionCookie } from "./session";

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "phamm@esuhsd.org,imjoshuahwang@gmail.com")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return adminEmails().includes(email.trim().toLowerCase());
}

export function allowedStudentDomain(): string {
  return process.env.ALLOWED_STUDENT_DOMAIN ?? "students.esuhsd.org";
}

/** The district's adult domain. Students live on a subdomain of it
 *  (students.esuhsd.org), so the student check must always run first. */
export function staffDomain(): string {
  return process.env.ALLOWED_STAFF_DOMAIN ?? "esuhsd.org";
}

function domainOf(email: string): string {
  const at = email.lastIndexOf("@");
  return at < 0 ? "" : email.slice(at + 1);
}

export function isStudentDomainEmail(email: string): boolean {
  return domainOf(email.trim().toLowerCase()) === allowedStudentDomain();
}

/** True for adult district addresses only — students.esuhsd.org is excluded
 *  even though it is a subdomain of esuhsd.org. */
export function isStaffDomainEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return domainOf(normalized) === staffDomain() && !isStudentDomainEmail(normalized);
}

/**
 * The single place role is decided. Order matters: ADMIN_EMAILS wins outright
 * (Josh's gmail is in the list and matches no district domain), then the
 * student domain, then any remaining adult district address.
 */
export function deriveRole(email: string): Role {
  const normalized = email.trim().toLowerCase();
  if (isAdminEmail(normalized)) return "admin";
  if (isStudentDomainEmail(normalized)) return "student";
  if (isStaffDomainEmail(normalized)) return "staff";
  return "student";
}

export function sessionUserFor(identity: { email: string; name: string }): SessionUser {
  const role = deriveRole(identity.email);
  return {
    email: identity.email,
    name: identity.name,
    role,
    isAdmin: role === "admin",
    isStaff: role === "admin" || role === "staff",
  };
}

export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const identity = verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (!identity) return null;
  return sessionUserFor(identity);
}
