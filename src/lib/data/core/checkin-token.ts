// Rotating QR check-in tokens (#185). Pure: the caller passes the secret and
// the clock, so the same code runs in the mock and Supabase paths and a test
// can pin time. HMAC(secret, opportunity id + 30s window); the secret lives in
// the server env and never reaches a client or the repo.

import { createHmac, timingSafeEqual } from "node:crypto";

export const CHECKIN_WINDOW_MS = 30_000;
/** Check-in opens this long before the shift starts. */
export const CHECKIN_EARLY_MS = 15 * 60_000;

export const checkinWindowIndex = (nowMs: number): number => Math.floor(nowMs / CHECKIN_WINDOW_MS);

function signature(secret: string, opportunityId: string, windowIndex: number): string {
  return createHmac("sha256", secret).update(`gatsby-checkin:v1:${opportunityId}:${windowIndex}`).digest().subarray(0, 16).toString("base64url");
}

export function signCheckinToken(input: { secret: string; opportunityId: string; nowMs: number }): string {
  const w = checkinWindowIndex(input.nowMs);
  return `${w.toString(36)}.${signature(input.secret, input.opportunityId, w)}`;
}

/** True when the token was signed in the current or the previous window
 *  (a token lives 30-60s, which absorbs clock skew and a slow scan). */
export function verifyCheckinToken(input: { secret: string; opportunityId: string; token: string; nowMs: number }): boolean {
  const parts = input.token.split(".");
  if (parts.length !== 2 || !/^[0-9a-z]{1,12}$/.test(parts[0])) return false;
  const w = parseInt(parts[0], 36);
  const now = checkinWindowIndex(input.nowMs);
  if (w !== now && w !== now - 1) return false;
  const expected = Buffer.from(signature(input.secret, input.opportunityId, w));
  const given = Buffer.from(parts[1]);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Epoch ms when the token minted at `nowMs` stops being the fresh one. */
export const nextCheckinRotationMs = (nowMs: number): number => (checkinWindowIndex(nowMs) + 1) * CHECKIN_WINDOW_MS;

/** Shift timing is an absolute instant, so no timezone is involved. */
export function checkinShiftState(opp: { startsAt: string; endsAt: string }, nowMs: number): "early" | "open" | "ended" {
  if (nowMs >= Date.parse(opp.endsAt)) return "ended";
  if (nowMs < Date.parse(opp.startsAt) - CHECKIN_EARLY_MS) return "early";
  return "open";
}
