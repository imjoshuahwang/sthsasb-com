// Signup rules shared by the mock backend and (later) the Supabase RPCs
// signup_atomic / cancel_signup (migrations 0031/0032). Pure: no I/O, no
// clock reads (callers pass `now`), so the two backends can't drift.

import { DataRejection } from "../errors";

export type GzCode =
  | "GZ001" | "GZ002" | "GZ003" | "GZ004" | "GZ005"
  | "GZ006" | "GZ007" | "GZ008" | "GZ009" | "GZ010" | "GZ012" | "GZ013" | "GZ014" | "GZ015" | "GZ016" | "GZ021" | "GZ022" | "GZ023" | "GZ024";

type Detail = Record<string, string | number>;

/** One catalog for every GZ code: HTTP status plus the warm default copy.
 *  Copy with a number or a name in it is a function of that detail. */
export const GZ_ERRORS: Record<GzCode, { status: number; message: (d?: Detail) => string }> = {
  GZ001: { status: 409, message: () => "Signups for this shift are closed." },
  GZ002: { status: 403, message: (d) => `This shift is for grades ${d?.grades ?? "other than yours"}.` },
  GZ003: { status: 409, message: (d) => `You're already signed up for ${d?.title ?? "another shift"}${d?.range ? ` ${d.range}` : " at that time"}.` },
  GZ004: { status: 409, message: () => "This shift already started. Ask your ASB advisor to change it." },
  GZ005: { status: 409, message: () => "Move them into a confirmed spot first." },
  GZ006: {
    status: 409,
    message: (d) => d?.confirmed !== undefined && d?.spots !== undefined
      ? `${d.confirmed} ${Number(d.confirmed) === 1 ? "person is" : "people are"} confirmed. Remove someone before lowering the spots to ${d.spots}.`
      : "People are confirmed in those spots. Remove someone before lowering the spots.",
  },
  GZ007: { status: 409, message: () => "That batch was already undone." },
  GZ008: { status: 400, message: () => "That code didn't work. Ask for a new one." },
  GZ009: { status: 403, message: () => "We can't find you on the roster. See your ASB advisor." },
  GZ010: { status: 409, message: (d) => `${d?.detail ?? "This has signups and credit"}. Archive it instead.` },
  GZ012: { status: 409, message: () => "This event needs a permission slip on file." },
  GZ013: { status: 409, message: () => "This phone already checked in someone else for this shift. Ask your ASB advisor." },
  GZ014: { status: 409, message: () => "That signup is no longer yours to move." },
  GZ015: { status: 409, message: () => "Choose another time in the same event." },
  GZ016: { status: 409, message: () => "That time is full. You still have your original spot." },
  GZ022: { status: 409, message: () => "You can only reflect on a shift you attended." },
  GZ023: { status: 409, message: () => "Reflections close 7 days after the shift." },
  GZ024: { status: 400, message: () => "Keep it to 280 characters." },
  GZ021: { status: 409, message: () => "Hours can't be deleted. Void the entry instead." },
};

export function gzRejection(code: GzCode, detail?: Detail): DataRejection {
  return new DataRejection(GZ_ERRORS[code].status, GZ_ERRORS[code].message(detail), code);
}

/** Maps a Postgres/PostgREST error {code,message} to the DataRejection the
 *  mock throws for the same case, or null when it isn't one of ours.
 *  GZxxx carries its own warm copy in `message`; 23P01 (the overlap EXCLUDE)
 *  is GZ003; 23514 on the confirmed_count check is GZ006. */
export function mapPostgresError(err: { code?: string | null; message?: string | null }): DataRejection | null {
  const code = err.code ?? "";
  // Hours batches (0033): an unknown batch and an empty selection.
  if (code === "P0002") return new DataRejection(404, "That batch does not exist.");
  if (code === "22023") return new DataRejection(400, "Select at least one student.");
  if (code in GZ_ERRORS) {
    const c = code as GzCode;
    return new DataRejection(GZ_ERRORS[c].status, err.message?.trim() || GZ_ERRORS[c].message(), c);
  }
  if (code === "23P01") return gzRejection("GZ003");
  if (code === "23514" && /confirmed_count/.test(err.message ?? "")) return gzRejection("GZ006");
  return null;
}

export type SlotKind = "confirmed" | "waitlist";

export function decideSlot(confirmedCount: number, capacity: number): SlotKind {
  return confirmedCount < capacity ? "confirmed" : "waitlist";
}

export interface ShiftWindow { id?: string; title: string; startsAt: string; endsAt: string }

/** The first of the student's active signups (waitlist included) whose
 *  [start,end) overlaps the candidate's. Half-open: back-to-back is fine. */
export function findOverlap<T extends ShiftWindow>(candidate: ShiftWindow, active: T[]): T | null {
  const cs = Date.parse(candidate.startsAt);
  const ce = Date.parse(candidate.endsAt);
  return active.find((o) => {
    if (candidate.id !== undefined && o.id === candidate.id) return false;
    return cs < Date.parse(o.endsAt) && Date.parse(o.startsAt) < ce;
  }) ?? null;
}

export function overlapRejection(clash: ShiftWindow): DataRejection {
  const parts = (iso: string) => {
    const [time, mer] = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Los_Angeles", hour: "numeric", minute: "2-digit", hour12: true,
    }).format(new Date(iso)).replace(/\u202f/g, " ").split(" ");
    return { time, mer };
  };
  const a = parts(clash.startsAt);
  const b = parts(clash.endsAt);
  const range = a.mer === b.mer ? `${a.time}-${b.time} ${b.mer}` : `${a.time} ${a.mer}-${b.time} ${b.mer}`;
  return gzRejection("GZ003", { title: clash.title, range });
}

interface CancelInput { asStaff: boolean; attended: boolean | null; startsAt: string; now: number | string | Date }

/** Students can't cancel once the shift started or attendance is marked;
 *  staff always can. Same rule as cancel_signup (GZ004). */
export function canCancel(input: CancelInput): boolean {
  if (input.asStaff) return true;
  return input.attended === null && new Date(input.now).getTime() < Date.parse(input.startsAt);
}

export function assertCanCancel(input: CancelInput): void {
  if (!canCancel(input)) throw gzRejection("GZ004");
}

/** A move may claim only a confirmed seat; a full target leaves the source alone. */
export function assertSwapSeat(confirmedCount: number, capacity: number): void {
  if (confirmedCount >= capacity) throw new DataRejection(409, "That time is full. You still have your original spot.");
}

export function assertSwapTargetOpen(input: { status: string; startsAt: string; publishAt?: string | null; archivedAt?: string | null }, now: number = Date.now()): void {
  if (input.status !== "open" || input.archivedAt || Date.parse(input.startsAt) <= now || (input.publishAt && Date.parse(input.publishAt) > now)) {
    throw gzRejection("GZ001");
  }
}

/** `eligibleGrades` null/empty = open to everyone. */
export function assertEligible(grade: number | null | undefined, eligibleGrades: number[] | null | undefined): void {
  if (!eligibleGrades || eligibleGrades.length === 0) return;
  if (grade == null || !eligibleGrades.includes(grade)) {
    const lo = Math.min(...eligibleGrades);
    const hi = Math.max(...eligibleGrades);
    throw gzRejection("GZ002", { grades: lo === hi ? String(lo) : `${lo}-${hi}` });
  }
}

export const REFLECTION_MAX = 280;
export const REFLECTION_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/** One plain line: control characters (newlines too) become spaces, ends trimmed;
 *  blank = null (clears it). Length counts code points, like char_length. Same as set_signup_reflection (0048). */
export function cleanReflection(raw: string | null | undefined): string | null {
  const t = (raw ?? "").replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim();
  if ([...t].length > REFLECTION_MAX) throw gzRejection("GZ024");
  return t || null;
}

/** Present, active, unvoided credit, and inside 7 days after the shift ends. */
export function assertCanReflect(input: { state: string; attended: boolean | null; hasLiveCredit: boolean; endsAt: string; now: number | string | Date }): void {
  if (input.state !== "active" || input.attended !== true || !input.hasLiveCredit) throw gzRejection("GZ022");
  if (new Date(input.now).getTime() > Date.parse(input.endsAt) + REFLECTION_WINDOW_MS) throw gzRejection("GZ023");
}
