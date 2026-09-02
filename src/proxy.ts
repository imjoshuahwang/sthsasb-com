// Backstop for the "student signed in but never finished their profile"
// redirect. Accounts can reach this state two ways: a pre-wizard account
// created before register-wizard.tsx existed, or (in theory) some other
// creation path — either way the student has no StudentProfile and would
// otherwise land on a page missing profile data with no way back to
// complete it.
//
// The primary catches are direct `redirect("/welcome")` calls at the two
// points that actually produce a new session/page for a student:
// establishSession() in login/actions.ts (sign-in and registration) and
// src/app/(site)/page.tsx (Home, students' normal landing page). Those fire
// from the exact Server Action/Server Component that would otherwise send
// the student somewhere else, so the browser's address bar always lands
// exactly where the content does.
//
// This Proxy exists for what those two miss: a student with an existing,
// still-valid 30-day session cookie who opens a bookmark or types a URL
// straight into a DEEPER route (/me, /clubs, /o/[id], /leaderboard) without
// passing through sign-in or Home first. A layout-level check can't do this
// instead: (site)/layout.tsx wraps /login and /welcome too, and Next 16
// layouts can't read the current pathname (see
// node_modules/next/dist/docs/.../layout.md, "Caveats > Pathname") — there'd
// be no way to exclude those two routes from a layout's own check without an
// infinite redirect loop. Proxy's `matcher` does that exclusion at the
// routing layer instead.
//
// Known limitation: this only reliably updates the browser's address bar for
// a hard navigation (typed URL, bookmark, external link, fresh tab).
// Redirecting a same-origin client-side transition (Next's router doing an
// RSC fetch for a <Link>) has been observed, live, to render the /welcome
// route's content while leaving the address bar on the original target —
// caught testing this feature, and the reason establishSession()/Home issue
// their own direct redirects instead of leaning on this file for those two
// paths. Acceptable here because a client-side transition to a page deep
// enough to skip both direct checks implies the student was already
// somewhere within the (site) shell — which those checks would have already
// intercepted before any such link became clickable.
//
// Proxy defaults to the Node.js runtime in Next 16 (not a separate Edge
// isolate), so this runs in the same process as the rest of the server and
// `db` (mock or Supabase) behaves exactly like it does everywhere else.
//
// Cost, as of the v2 session cookie (src/lib/auth/session.ts): normally
// ZERO DB calls. The cookie's `profileComplete` flag is written once, at
// mint time (establishSession) and refreshed once, when the wizard actually
// finishes (welcome/actions.ts's completeStudentProfile) — so a v2 cookie is
// trusted directly here, no lookup needed. The only case that still pays for
// a getStudentProfile lookup is a v1 cookie minted before this change
// (`identity.profileComplete === undefined`): those age out naturally within
// MAX_AGE_SECONDS of deploying this, and until they do, this fallback keeps
// them behaving exactly as before rather than guessing.

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { deriveRole } from "@/lib/auth";
import { SESSION_COOKIE, verifySessionCookie } from "@/lib/auth/session";
import { db } from "@/lib/data";

export default async function proxy(request: NextRequest) {
  const identity = verifySessionCookie(request.cookies.get(SESSION_COOKIE)?.value);
  if (!identity) return NextResponse.next();
  if (deriveRole(identity.email) !== "student") return NextResponse.next();

  const hasProfile = identity.profileComplete !== undefined
    ? identity.profileComplete
    : !!(await db.getStudentProfile(identity.email));
  if (hasProfile) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/welcome";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    // Every (site) route except /login, /logout, and /welcome themselves (both GET
    // page loads and the POST Server Function calls each defines), plus the
    // usual static/asset/admin/api exclusions. /admin/* is excluded too:
    // staff/admin never carry a StudentProfile, so it would always be a
    // no-op there, but excluding it keeps this Proxy scoped to the surface
    // it's actually meant for.
    "/((?!admin|login|logout|welcome|api|_next/static|_next/image|favicon.ico).*)",
  ],
};
