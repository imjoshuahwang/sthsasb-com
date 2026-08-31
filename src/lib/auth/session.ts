// Signed session cookie. Format: base64url(JSON{email,name,exp,v:2,
// profileComplete}) + "." + HMAC-SHA256(payload, AUTH_SECRET) — HMAC over
// the exact base64url payload string, verified with
// crypto.timingSafeEqual so comparison time never leaks how much of the
// signature matched.
//
// Prod with no AUTH_SECRET set: mint() throws (refuse to hand out a cookie
// signed with nothing) and verify() returns null (refuse to trust one too).
// Dev falls back to a fixed secret so localhost needs zero env — that
// fallback is intentionally never used when NODE_ENV === "production".
//
// v history: v1 carried only {email,name,exp}. v2 adds `profileComplete` so
// callers (src/proxy.ts, src/app/(site)/page.tsx) can answer "does this
// student have a profile yet" straight from the cookie instead of a DB
// round trip on every request. A cookie minted before this change decodes
// as v1 here and comes back with `profileComplete: undefined` — never
// guessed as true or false — so callers can tell "cookie says complete",
// "cookie says incomplete", and "cookie predates this feature" apart and
// fall back to a real DB check only for that last case. v1 cookies age out
// naturally within MAX_AGE_SECONDS of this deploy.

import { createHmac, timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "asb_session";
const DEV_SECRET = "dev-only-insecure-secret-do-not-use-in-prod";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

interface SessionPayloadV2 {
  email: string;
  name: string;
  exp: number; // unix seconds
  v: 2;
  profileComplete: boolean;
}

// v1 payload shape (no longer minted, only decoded for backward compat):
// { email: string; name: string; exp: number; v: 1 }
// verifySessionCookie below parses the raw JSON as Record<string, unknown>
// and narrows both shapes manually rather than naming a union type, since
// `v` is the discriminant and each shape needs field-by-field validation
// against untrusted input anyway.

function secret(): string {
  const fromEnv = process.env.AUTH_SECRET;
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is not set. Refusing to mint a session cookie in production.");
  }
  return DEV_SECRET;
}

function sign(payload: string, key: string): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

export function mintSessionCookie(user: { email: string; name: string; profileComplete: boolean }): string {
  const key = secret();
  const payload: SessionPayloadV2 = {
    email: user.email,
    name: user.name,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
    v: 2,
    profileComplete: user.profileComplete,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(body, key)}`;
}

/**
 * `profileComplete` is `undefined` when the cookie predates this field
 * (a v1 cookie) — that is NOT the same as `false`. Callers must branch on
 * `undefined` explicitly and fall back to a live DB check in that case;
 * treating `undefined` as falsy would wrongly send every pre-existing
 * session to /welcome.
 */
export function verifySessionCookie(
  raw: string | undefined,
): { email: string; name: string; profileComplete: boolean | undefined } | null {
  if (!raw) return null;
  let key: string;
  try {
    key = secret();
  } catch {
    return null;
  }

  const dot = raw.lastIndexOf(".");
  if (dot < 0) return null;
  const body = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!body || !sig) return null;

  const expectedSig = sign(body, key);
  const sigBuf = Buffer.from(sig, "base64url");
  const expectedBuf = Buffer.from(expectedSig, "base64url");
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) return null;

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof payload !== "object" || payload === null) return null;
  const p = payload as Record<string, unknown>;
  if (
    typeof p.email !== "string" ||
    typeof p.name !== "string" ||
    typeof p.exp !== "number" ||
    (p.v !== 1 && p.v !== 2) ||
    (p.v === 2 && typeof p.profileComplete !== "boolean")
  ) {
    return null;
  }
  if (p.exp < Math.floor(Date.now() / 1000)) return null; // expired

  return {
    email: p.email,
    name: p.name,
    profileComplete: p.v === 2 ? (p.profileComplete as boolean) : undefined,
  };
}

export const sessionCookieOptions = {
  httpOnly: true as const,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/" as const,
  maxAge: MAX_AGE_SECONDS,
};
