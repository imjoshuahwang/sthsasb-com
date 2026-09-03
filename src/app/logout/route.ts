import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/session";

/**
 * A normal POST/303 logout forces a fresh document request. That matters for
 * identity shown in layouts: a client-side Server Action redirect can leave
 * the previous account shell visible while the transition is pending or when
 * browser history restores it.
 */
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const requestUrl = new URL(request.url);
  const hostOrigin = request.headers.get("host")
    ? `${requestUrl.protocol}//${request.headers.get("host")}`
    : null;
  if (origin && origin !== requestUrl.origin && origin !== hostOrigin) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  const jar = await cookies();
  jar.delete(SESSION_COOKIE);

  const response = NextResponse.redirect(new URL("/login", request.url), { status: 303 });
  // Chromium can now restore no-store pages from its back/forward cache. Clear
  // this origin's document cache at logout so Back cannot repaint a private
  // admin shell without a request that re-checks the deleted session cookie.
  response.headers.set("Clear-Site-Data", '"cache"');
  return response;
}
