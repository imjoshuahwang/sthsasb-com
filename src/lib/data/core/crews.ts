// Practice-crew rules shared by the mock backend and the crew RPCs (migration
// 0048, #179). Pure: no I/O, no clock reads (callers pass `now`).

import { DataRejection } from "../errors";
import { paletteHex } from "../../../components/admin/opportunity-colors";

export type CrewKind = "class" | "club";

export interface CrewInput {
  kind: CrewKind;
  classYear?: number | null;
  clubName?: string | null;
  name: string;
}

export interface ValidCrew {
  kind: CrewKind;
  classYear: number | null;
  clubName: string | null;
  name: string;
}

export type CrewErrorCode = "GZ030" | "GZ031";

/** Crew-specific codes; roster misses reuse GZ009 from the shared catalog. */
export const CREW_ERRORS: Record<CrewErrorCode, { status: number; message: () => string }> = {
  GZ030: { status: 404, message: () => "That crew does not exist." },
  GZ031: { status: 403, message: () => "You're not on that crew. Ask your crew lead." },
};

export function crewRejection(code: CrewErrorCode): DataRejection {
  return new DataRejection(CREW_ERRORS[code].status, CREW_ERRORS[code].message());
}

const bad = (message: string) => new DataRejection(400, message);

export function validateCrewInput(input: CrewInput): ValidCrew {
  const name = (input.name ?? "").trim();
  if (!name) throw bad("Give the crew a name.");
  const clubName = input.clubName?.trim() || null;
  const classYear = input.classYear ?? null;
  if (input.kind === "class") {
    if (classYear === null || !Number.isInteger(classYear) || classYear < 2000 || classYear > 2100) {
      throw bad("Enter the class year, like 2028.");
    }
    if (clubName) throw bad("A class crew has no club.");
    return { kind: "class", classYear, clubName: null, name };
  }
  if (input.kind === "club") {
    if (!clubName) throw bad("Enter the club name.");
    if (classYear !== null) throw bad("A club crew has no class year.");
    return { kind: "club", classYear: null, clubName, name };
  }
  throw bad("A crew is for a class or a club.");
}

/** Distinct, trimmed, lowercased emails; empty is refused (same copy as bulk hours). */
export function normalizeCrewEmails(emails: string[]): string[] {
  const out = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (out.length === 0) throw bad("Select at least one student.");
  return out;
}

export interface PracticeSession { id?: string; startsAt: string; endsAt: string }

/** The earliest session that has not ended yet (one in progress still counts), or null. */
export function nextPractice<T extends PracticeSession>(sessions: readonly T[], now: number | string | Date): T | null {
  const t = new Date(now).getTime();
  let best: T | null = null;
  for (const s of sessions) {
    if (Date.parse(s.endsAt) <= t) continue;
    if (best === null || Date.parse(s.startsAt) < Date.parse(best.startsAt)) best = s;
  }
  return best;
}

/** Practices are open to the whole crew, so the cap is effectively off (check-in rides signUp). */
export const CREW_PRACTICE_CAPACITY = 500;
export const CREW_EVENT_COLOR = paletteHex("Orange");

/** Check-in is members only; null means the shift is not a crew practice at all. */
export function assertCrewMember(members: readonly string[] | null, email: string): void {
  if (members === null) throw new DataRejection(404, "That is not a crew practice.");
  if (!members.includes(email.trim().toLowerCase())) throw crewRejection("GZ031");
}

/** Member check, then the existing signUp + setAttendance path (no new hours path). */
export async function checkInVia(
  api: {
    signUp(i: { opportunityId: string; studentEmail: string }): Promise<{ id: string }>;
    setAttendance(i: { signupId: string; attended: boolean; actor: string }): Promise<void>;
  },
  members: readonly string[] | null,
  input: { opportunityId: string; studentEmail: string; actor: string },
) {
  const studentEmail = input.studentEmail.trim().toLowerCase();
  assertCrewMember(members, studentEmail);
  const su = await api.signUp({ opportunityId: input.opportunityId, studentEmail });
  await api.setAttendance({ signupId: su.id, attended: true, actor: input.actor });
  return su;
}
