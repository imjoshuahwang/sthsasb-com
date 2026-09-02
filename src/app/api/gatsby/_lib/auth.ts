// Shared auth + response helpers for the Gatsby bridge (src/app/api/gatsby/**).
// Every route in this tree must call requireGatsbyAuth() before touching `db`.
//
// Contract: header `Authorization: Bearer ${GATSBY_SHARED_SECRET}`.
//   - GATSBY_SHARED_SECRET unset or empty -> 503 "bridge not configured".
//     Never fall through to allow-all just because the env var is missing.
//   - Header missing / malformed / wrong token -> 401.
// On success, returns null and the caller proceeds.

import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

export function errorResponse(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

/** For the unexpected-failure branch of a route's catch block only — never
 * for an `ActionError`, whose message is deliberately written for the caller
 * and must keep flowing through unchanged. An uncaught Supabase/PostgREST
 * error can carry column names, constraint names, or query internals, so it
 * is logged here (server-side, with `context` to say where it came from) and
 * replaced with a generic message before it reaches the bearer-token client. */
export function internalErrorResponse(context: string, error: unknown): NextResponse {
  console.error(context, error);
  return errorResponse(500, "Something went wrong processing that request.");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function requireGatsbyAuth(req: NextRequest): NextResponse | null {
  const secret = process.env.GATSBY_SHARED_SECRET;
  if (!secret) {
    return errorResponse(503, "bridge not configured");
  }
  const header = req.headers.get("authorization") ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token || !safeEqual(token, secret)) {
    return errorResponse(401, "unauthorized");
  }
  return null;
}
