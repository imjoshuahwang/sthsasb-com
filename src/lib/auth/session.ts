// Signed session cookie. Format: base64url(JSON{email,name,exp,v:1}) + "." +
// HMAC-SHA256(payload, AUTH_SECRET) — HMAC over the exact base64url payload
// string, verified with crypto.timingSafeEqual so comparison time never
// leaks how much of the signature matched.
//
// Prod with no AUTH_SECRET set: mint() throws (refuse to hand out a cookie
// signed with nothing) and verify() returns null (refuse to trust one too).
// Dev falls back to a fixed secret so localhost needs zero env — that
// fallback is intentionally never used when NODE_ENV === "production".

import { createHmac, timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "asb_session";
const DEV_SECRET = "dev-only-insecure-secret-do-not-use-in-prod";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

interface SessionPayload {
  email: string;
  name: string;
  exp: number; // unix seconds
  v: 1;
}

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

export function mintSessionCookie(user: { email: string; name: string }): string {
  const key = secret();
  const payload: SessionPayload = {
    email: user.email,
    name: user.name,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS,
    v: 1,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(body, key)}`;
}

export function verifySessionCookie(raw: string | undefined): { email: string; name: string } | null {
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
  if (
    typeof payload !== "object" || payload === null ||
    typeof (payload as SessionPayload).email !== "string" ||
    typeof (payload as SessionPayload).name !== "string" ||
    typeof (payload as SessionPayload).exp !== "number" ||
    (payload as SessionPayload).v !== 1
  ) {
    return null;
  }
  const { email, name, exp } = payload as SessionPayload;
  if (exp < Math.floor(Date.now() / 1000)) return null; // expired

  return { email, name };
}

export const sessionCookieOptions = {
  httpOnly: true as const,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/" as const,
  maxAge: MAX_AGE_SECONDS,
};
