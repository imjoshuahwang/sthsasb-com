// Rolling session refresh.
//
// The session cookie carries a 400-day Max-Age (see SESSION_MAX_AGE), but a
// fixed expiry still eventually logs someone out mid-year. This proxy
// re-issues the same cookie value with a fresh Max-Age on every navigation, so
// the clock restarts every time the site is used: an active student or staff
// member is never signed out, and an abandoned account still ages out on its
// own. It deliberately does NOT decode or validate the cookie — that's
// getSession()'s job, and doing crypto-free passthrough here keeps the proxy
// cheap enough to run on every request. It also keeps this file free of shared
// module imports, which Next.js 16 explicitly warns proxies not to rely on —
// hence the two constants duplicated from src/lib/auth/index.ts below.
//
// This is `proxy.ts`, not `middleware.ts`: the middleware file convention is
// deprecated in Next.js 16 and renamed to proxy, with the exported function
// renamed to match.

import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE = "asb_session";
const SESSION_MAX_AGE = 400 * 24 * 60 * 60;
const STUDENT_DETAIL = /^\/admin\/students\/([^/]+)$/;
const STUDENT_EMAIL = /^[^\s@]+@students\.esuhsd\.org$/i;

export function proxy(req: NextRequest) {
  const detailMatch = req.nextUrl.pathname.match(STUDENT_DETAIL);
  if (detailMatch) {
    let email = "";
    try {
      email = decodeURIComponent(detailMatch[1]);
    } catch {
      // Keep the empty value below: malformed URL encoding is not a student.
    }
    // Cache Components stream a route shell before page-level `notFound()` can
    // run, which correctly renders our styled 404 but sends HTTP 200. Reject
    // an address that can never identify a student here, before streaming,
    // then rewrite to the normal page-level notFound boundary for its UI.
    if (!STUDENT_EMAIL.test(email)) {
      const missing = req.nextUrl.clone();
      missing.pathname = "/admin/students/__missing__";
      const response = NextResponse.rewrite(missing, { status: 404 });
      const existing = req.cookies.get(SESSION_COOKIE)?.value;
      if (existing) {
        response.cookies.set(SESSION_COOKIE, existing, {
          httpOnly: true,
          sameSite: "lax",
          path: "/",
          maxAge: SESSION_MAX_AGE,
          secure: process.env.NODE_ENV === "production",
        });
      }
      return response;
    }
  }
  const res = NextResponse.next();
  const existing = req.cookies.get(SESSION_COOKIE)?.value;
  if (existing) {
    res.cookies.set(SESSION_COOKIE, existing, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE,
      secure: process.env.NODE_ENV === "production",
    });
  }
  return res;
}

export const config = {
  // Everything except Next's own assets and the auth route itself (which sets
  // the cookie authoritatively and must not have it overwritten by a stale
  // request-side value read on the way in).
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/auth).*)"],
};
