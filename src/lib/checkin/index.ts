import "server-only";

// QR check-in seam (#185). One function turns a scanned link into attendance:
// verify the rotating token, require a signed-in student with a confirmed
// signup on this shift, then mark attended through db.setAttendance (the same
// set_attendance_atomic path staff use, so hours land on the one ledger).
// #186's device check belongs right before the write in `checkIn`.
//
// audit_log.source only allows rpc|trigger, so the method is recorded as the
// actor `qr:<student email>` on the signup.attendance row (no migration).

import { db as defaultDb, type DataAPI } from "@/lib/data";
import { DataRejection } from "@/lib/data/errors";
import {
  checkinShiftState, nextCheckinRotationMs, signCheckinToken, verifyCheckinToken,
} from "@/lib/data/core/checkin-token";

type CheckinDb = Pick<DataAPI, "getOpportunity" | "listSignupsForStudent" | "setAttendance">;

const DEV_SECRET = "dev-only-checkin-secret-not-for-production";
const MIN_SECRET_LENGTH = 32;

/** CHECKIN_SECRET if set, else AUTH_SECRET; server env only, never a client or the repo. */
export function checkinSecret(): string {
  const fromEnv = process.env.CHECKIN_SECRET || process.env.AUTH_SECRET;
  const isProd = process.env.NODE_ENV === "production";
  if (fromEnv) {
    if (isProd && fromEnv.length < MIN_SECRET_LENGTH) throw new Error("CHECKIN_SECRET is too short for production.");
    return fromEnv;
  }
  if (isProd) throw new Error("CHECKIN_SECRET (or AUTH_SECRET) is not set. Refusing to sign check-in codes.");
  return DEV_SECRET;
}

export type CheckinFailure =
  | "unknown-shift" | "expired" | "signed-out" | "early" | "ended"
  | "no-signup" | "wrong-shift" | "waitlisted" | "marked-absent" | "device-used";

export type CheckinOutcome =
  | { ok: true; already: boolean; title: string }
  | { ok: false; reason: CheckinFailure; message: string; title?: string };

const MESSAGES: Record<CheckinFailure, string> = {
  "unknown-shift": "We could not find that shift.",
  "expired": "That code expired. Scan the screen again.",
  "signed-out": "Sign in with your school account, then scan again.",
  "early": "Check-in is not open yet.",
  "ended": "This shift is over.",
  "no-signup": "You are not signed up for this shift.",
  "wrong-shift": "You are signed up for a different shift. Scan the code for your own shift.",
  "waitlisted": "You are on the waitlist for this shift. Ask your ASB advisor.",
  "marked-absent": "Staff marked you absent for this shift. See an ASB staff member.",
  "device-used": "This phone already checked in someone else for this shift. Ask your ASB advisor.",
};
const fail = (reason: CheckinFailure, title?: string): CheckinOutcome => ({ ok: false, reason, message: MESSAGES[reason], title });

export async function checkIn(
  input: { opportunityId: string; token: string; student: { email: string } | null; deviceId?: string | null; nowMs?: number; secret?: string },
  deps: { db: CheckinDb } = { db: defaultDb },
): Promise<CheckinOutcome> {
  const nowMs = input.nowMs ?? Date.now();
  const opp = await deps.db.getOpportunity(input.opportunityId);
  if (!opp) return fail("unknown-shift");
  if (!verifyCheckinToken({ secret: input.secret ?? checkinSecret(), opportunityId: opp.id, token: input.token, nowMs })) {
    return fail("expired", opp.title);
  }
  if (!input.student) return fail("signed-out", opp.title);
  const state = checkinShiftState(opp, nowMs);
  if (state !== "open") return fail(state, opp.title);

  const mine = await deps.db.listSignupsForStudent(input.student.email);
  const signup = mine.find((s) => s.opportunityId === opp.id);
  if (!signup) return fail(mine.length > 0 ? "wrong-shift" : "no-signup", opp.title);
  if (signup.slot !== "confirmed") return fail("waitlisted", opp.title);
  if (signup.attended === false) return fail("marked-absent", opp.title);
  if (signup.attended === true) return { ok: true, already: true, title: opp.title };

  try {
    await deps.db.setAttendance({ signupId: signup.id, attended: true, actor: `qr:${input.student.email}`, deviceId: input.deviceId });
  } catch (e) {
    if (e instanceof DataRejection && e.status === 409 && /phone already checked in/.test(e.message)) return fail("device-used", opp.title);
    throw e;
  }
  return { ok: true, already: false, title: opp.title };
}

/** Staff side: the code to show now and when to ask for the next one. */
export async function currentCheckinCode(
  opportunityId: string,
  deps: { db: Pick<DataAPI, "getOpportunity"> } = { db: defaultDb },
  nowMs: number = Date.now(),
): Promise<{ title: string; state: "early" | "open" | "ended"; startsAt: string; token: string | null; refreshInMs: number } | null> {
  const opp = await deps.db.getOpportunity(opportunityId);
  if (!opp) return null;
  const state = checkinShiftState(opp, nowMs);
  const token = state === "open" ? signCheckinToken({ secret: checkinSecret(), opportunityId: opp.id, nowMs }) : null;
  return { title: opp.title, state, startsAt: opp.startsAt, token, refreshInMs: nextCheckinRotationMs(nowMs) - nowMs };
}
