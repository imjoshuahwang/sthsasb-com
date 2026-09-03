// Signed session cookie. Format: base64url(JSON{email,name,exp,v:2,
// profileComplete}) + "." + HMAC-SHA256(payload, AUTH_SECRET) — HMAC over
// the exact base64url payload string, verified with
// crypto.timingSafeEqual so comparison time never leaks how much of the
// signature matched.
//
// Prod with no AUTH_SECRET set: mint() throws (refuse to hand out a cookie
// signed with nothing) and verify() returns null (refuse to trust one too).
// Dev falls back to a fixed secret so localhost needs zero env — that
// fallback is intentionally never used when NODE_ENV === "production". Prod
// also refuses a *placeholder* AUTH_SECRET (the literal value this repo's
// own .env.example ships, or anything else that obviously reads as
// "replace me") and anything shorter than MIN_SECRET_LENGTH — an env var
// that is merely non-empty is not the same as one that's actually secret,
// and the failure mode for getting this wrong (forgeable session cookies)
// is bad enough that it must fail startup loudly, not silently degrade.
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
//
// v3 adds `sessionGeneration`, a per-account counter signed in at mint time
// so a stolen cookie can be invalidated by a password reset (P0-4). Every new
// cookie is v3: making the counter required at the mint boundary prevents a
// refresh path from silently downgrading a protected session to v2.

import { createHmac, timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "asb_session";
const DEV_SECRET = "dev-only-insecure-secret-do-not-use-in-prod";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days
const MIN_SECRET_LENGTH = 32;

interface SessionPayloadV3 {
  email: string;
  name: string;
  exp: number; // unix seconds
  v: 3;
  profileComplete: boolean;
  sessionGeneration: number;
}

// v1 payload shape (no longer minted, only decoded for backward compat):
// { email: string; name: string; exp: number; v: 1 }
// verifySessionCookie below parses the raw JSON as Record<string, unknown>
// and narrows both shapes manually rather than naming a union type, since
// `v` is the discriminant and each shape needs field-by-field validation
// against untrusted input anyway.

// Values that are "set" but obviously not a real secret — the literal
// .env.example placeholder plus a handful of generic templated-looking
// variants, so a copy/paste like `AUTH_SECRET=your-secret-here` or
// `AUTH_SECRET=CHANGE_ME` is rejected the same way. Deliberately a
// substring/pattern check, not just an exact-match set: a placeholder
// prefixed or suffixed with a project name (`change-me-sthsasb`) is still
// a placeholder.
const PLACEHOLDER_PATTERN = /change.?me|replace.?me|your.?(secret|key|value).*here|<[^>]*>|^x+$|^0+$/i;
const KNOWN_PLACEHOLDER_SECRETS = new Set([
  "change-me-to-a-long-random-string",
  "changeme",
  "change-me",
  "your-secret-here",
  "replace-me",
  "secret",
  "password",
]);

function isPlaceholderSecret(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  return KNOWN_PLACEHOLDER_SECRETS.has(normalized) || PLACEHOLDER_PATTERN.test(normalized);
}

function secret(): string {
  const fromEnv = process.env.AUTH_SECRET;
  const isProd = process.env.NODE_ENV === "production";
  if (fromEnv) {
    if (isProd && isPlaceholderSecret(fromEnv)) {
      throw new Error(
        "AUTH_SECRET is set to a placeholder value (e.g. the .env.example default). " +
        "Generate a real secret with `openssl rand -base64 32` before deploying to production.",
      );
    }
    if (isProd && fromEnv.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `AUTH_SECRET is too short (${fromEnv.length} chars; need at least ${MIN_SECRET_LENGTH}) ` +
        "to safely sign session cookies in production. Generate one with `openssl rand -base64 32`.",
      );
    }
    return fromEnv;
  }
  if (isProd) {
    throw new Error("AUTH_SECRET is not set. Refusing to mint a session cookie in production.");
  }
  return DEV_SECRET;
}

function sign(payload: string, key: string): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

export function mintSessionCookie(
  user: { email: string; name: string; profileComplete: boolean; sessionGeneration: number },
): string {
  const key = secret();
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE_SECONDS;
  if (!Number.isSafeInteger(user.sessionGeneration) || user.sessionGeneration < 1) {
    throw new Error("Cannot mint a session cookie without a valid session generation.");
  }
  const payload: SessionPayloadV3 = {
    email: user.email,
    name: user.name,
    exp,
    v: 3,
    profileComplete: user.profileComplete,
    sessionGeneration: user.sessionGeneration,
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
 *
 * `sessionGeneration` is `undefined` only for legacy v1/v2 cookies minted
 * before generation-bound sessions were mandatory. getSession() rejects
 * those because they cannot prove whether they predate a password reset.
 */
export function verifySessionCookie(
  raw: string | undefined,
): { email: string; name: string; profileComplete: boolean | undefined; sessionGeneration: number | undefined } | null {
  if (!raw || raw.length > 4096) return null;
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
  // HMAC-SHA256 in unpadded base64url is exactly 43 canonical characters.
  // Buffer.from(..., "base64url") is deliberately permissive and otherwise
  // ignores junk suffixes such as "!" or "..", accepting malformed cookies.
  if (!/^[A-Za-z0-9_-]{43}$/.test(sig)) return null;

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
    !Number.isSafeInteger(p.exp) ||
    (p.v !== 1 && p.v !== 2 && p.v !== 3) ||
    ((p.v === 2 || p.v === 3) && typeof p.profileComplete !== "boolean") ||
    (p.v === 3 && (!Number.isSafeInteger(p.sessionGeneration) || (p.sessionGeneration as number) < 1))
  ) {
    return null;
  }
  if ((p.exp as number) <= Math.floor(Date.now() / 1000)) return null; // expired

  return {
    email: p.email,
    name: p.name,
    profileComplete: p.v !== 1 ? (p.profileComplete as boolean) : undefined,
    sessionGeneration: p.v === 3 ? (p.sessionGeneration as number) : undefined,
  };
}

export const sessionCookieOptions = {
  httpOnly: true as const,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/" as const,
  maxAge: MAX_AGE_SECONDS,
};
