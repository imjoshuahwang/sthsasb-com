import { describe, expect, it } from "vitest";
import {
  CHECKIN_WINDOW_MS, checkinShiftState, checkinWindowIndex, signCheckinToken, verifyCheckinToken,
} from "../core/checkin-token";

const SECRET = "test-secret-test-secret-test-secret";
const OPP = "opp-1";
const T0 = Math.floor(Date.UTC(2026, 9, 22, 20, 0, 0) / CHECKIN_WINDOW_MS) * CHECKIN_WINDOW_MS; // a window boundary

describe("checkin token", () => {
  it("verifies in its own window and the next one (the previous-window rule), not after", () => {
    const token = signCheckinToken({ secret: SECRET, opportunityId: OPP, nowMs: T0 + 5_000 });
    expect(verifyCheckinToken({ secret: SECRET, opportunityId: OPP, token, nowMs: T0 + 29_999 })).toBe(true);
    expect(verifyCheckinToken({ secret: SECRET, opportunityId: OPP, token, nowMs: T0 + CHECKIN_WINDOW_MS + 1 })).toBe(true);
    expect(verifyCheckinToken({ secret: SECRET, opportunityId: OPP, token, nowMs: T0 + 2 * CHECKIN_WINDOW_MS })).toBe(false);
    expect(verifyCheckinToken({ secret: SECRET, opportunityId: OPP, token, nowMs: T0 + 10 * 60_000 })).toBe(false);
  });

  it("refuses a token from the future window", () => {
    const token = signCheckinToken({ secret: SECRET, opportunityId: OPP, nowMs: T0 + CHECKIN_WINDOW_MS });
    expect(verifyCheckinToken({ secret: SECRET, opportunityId: OPP, token, nowMs: T0 })).toBe(false);
  });

  it("is bound to the opportunity and the secret", () => {
    const token = signCheckinToken({ secret: SECRET, opportunityId: OPP, nowMs: T0 });
    expect(verifyCheckinToken({ secret: SECRET, opportunityId: "opp-2", token, nowMs: T0 })).toBe(false);
    expect(verifyCheckinToken({ secret: "another-secret-another-secret-xx", opportunityId: OPP, token, nowMs: T0 })).toBe(false);
  });

  it("rejects malformed and tampered tokens without throwing", () => {
    const token = signCheckinToken({ secret: SECRET, opportunityId: OPP, nowMs: T0 });
    const [w, sig] = token.split(".");
    for (const bad of ["", "x", ".", `${w}.`, `.${sig}`, `${w}.${sig}x`, `${w}.${"A".repeat(sig.length)}`, `zz.${sig}`, `${w}.${sig}.${sig}`]) {
      expect(verifyCheckinToken({ secret: SECRET, opportunityId: OPP, token: bad, nowMs: T0 })).toBe(false);
    }
  });

  it("changes every 30 seconds and is stable inside one", () => {
    const a = signCheckinToken({ secret: SECRET, opportunityId: OPP, nowMs: T0 });
    expect(signCheckinToken({ secret: SECRET, opportunityId: OPP, nowMs: T0 + 29_000 })).toBe(a);
    expect(signCheckinToken({ secret: SECRET, opportunityId: OPP, nowMs: T0 + 30_000 })).not.toBe(a);
    expect(checkinWindowIndex(T0 + 30_000)).toBe(checkinWindowIndex(T0) + 1);
  });
});

describe("checkinShiftState", () => {
  const shift = { startsAt: "2026-10-22T20:00:00Z", endsAt: "2026-10-22T22:00:00Z" };
  const start = Date.parse(shift.startsAt);
  it("opens 15 minutes before start and closes at end", () => {
    expect(checkinShiftState(shift, start - 16 * 60_000)).toBe("early");
    expect(checkinShiftState(shift, start - 15 * 60_000)).toBe("open");
    expect(checkinShiftState(shift, start + 60_000)).toBe("open");
    expect(checkinShiftState(shift, Date.parse(shift.endsAt) - 1)).toBe("open");
    expect(checkinShiftState(shift, Date.parse(shift.endsAt))).toBe("ended");
  });
});
