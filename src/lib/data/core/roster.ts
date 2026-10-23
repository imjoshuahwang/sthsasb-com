// Pure roster-import logic, the mock's mirror of public.upsert_roster_batch
// (migration 0030). Same validation order, same diff shape, same hash-guard
// semantics. No I/O: the caller applies `next` in one synchronous mutation.

import { DataRejection } from "../errors";

export type RosterImportRow = {
  email: string;
  studentId: string;
  firstName: string;
  lastName: string;
  preferredName?: string;
  gradeLevel: number;
};

/** Mirrors the RPC's returned JSON. `new` and `deactivated` are emails. */
export type RosterDiff = {
  new: string[];
  changed: { email: string; fields: string[] }[];
  unchanged: number;
  deactivated: string[];
  bad: { row: number; reason: string }[];
  hash: string;
  /** Set on a committed import only. */
  batch?: string;
};

export type RosterRecord = {
  email: string;
  studentId: string;
  firstName: string;
  lastName: string;
  preferredName: string | null;
  gradeLevel: number | null;
  active: boolean;
  source: "csv" | "backfill" | "manual";
  importBatch: string | null;
  /** School year of the permission slip on file (#178); on file iff it equals the current school_year. */
  slipSchoolYear?: string | null;
  /** Last session start or dismiss on student home (0048, #197); null = never visited. */
  lastSeenAt?: string | null;
};

export type RosterIdentity = { fullName: string; shortName: string; gradeLevel: number | null };

/** What a student sees at sign-up: "Maya T." (preferred name wins), plus the
 *  full name the account is created under. Shared by mock and Supabase. */
export function rosterIdentity(r: { firstName: string; lastName: string; preferredName: string | null; gradeLevel: number | null }): RosterIdentity {
  const first = r.firstName.trim();
  const last = r.lastName.trim();
  const given = r.preferredName?.trim() || first;
  return { fullName: `${first} ${last}`.trim(), shortName: last ? `${given} ${last[0].toUpperCase()}.` : given, gradeLevel: r.gradeLevel };
}

/** Identity for a student known only by a single display name (a students/profile
 *  row with no roster row): first word is the given name, the rest the surname. */
export function rosterIdentityFromName(name: string, gradeLevel: number | null): RosterIdentity {
  const [first = "", ...rest] = name.trim().split(/\s+/);
  return rosterIdentity({ firstName: first, lastName: rest.join(" "), preferredName: null, gradeLevel });
}

export const DEFAULT_STUDENT_DOMAIN = "students.esuhsd.org";

/** Small deterministic string hash (the mock has no md5; only the dry-run to
 *  commit round trip needs it). */
function hashOf(text: string): string {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = (Math.imul(b ^ text.charCodeAt(i), 0x85ebca6b) + a) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

const cmp = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);

export function planRosterImport(input: {
  rows: RosterImportRow[];
  existing: Iterable<RosterRecord>;
  dryRun: boolean;
  diffHash?: string | null;
  domain?: string;
  batchId: string;
}): { diff: RosterDiff; next: RosterRecord[] | null } {
  const { rows, dryRun, diffHash, batchId } = input;
  const domain = (input.domain ?? DEFAULT_STUDENT_DOMAIN).toLowerCase();
  if (!Array.isArray(rows) || typeof dryRun !== "boolean") {
    throw new DataRejection(422, "That file did not look like a roster.");
  }
  if (rows.length === 0) throw new DataRejection(422, "That file has no students in it.");

  const roster = new Map<string, RosterRecord>();
  for (const r of input.existing) roster.set(r.email, r);
  const byStudentId = new Map<string, string>();
  for (const r of roster.values()) byStudentId.set(r.studentId, r.email);

  const raw = rows.map((r, i) => ({
    ord: i + 1,
    email: (r.email ?? "").trim().toLowerCase(),
    studentId: (r.studentId ?? "").trim(),
    firstName: (r.firstName ?? "").trim(),
    lastName: (r.lastName ?? "").trim(),
    preferredName: (r.preferredName ?? "").trim() || null,
    gradeText: String(r.gradeLevel ?? "").trim(),
  }));
  const emailCount = new Map<string, number>();
  const idCount = new Map<string, number>();
  for (const r of raw) {
    emailCount.set(r.email, (emailCount.get(r.email) ?? 0) + 1);
    idCount.set(r.studentId, (idCount.get(r.studentId) ?? 0) + 1);
  }

  const reasonFor = (r: (typeof raw)[number]): string | null => {
    if (r.email === "") return "Missing email";
    if (!/^[^@\s]+@[^@\s]+$/.test(r.email)) return "Email does not look right";
    if (r.email.split("@")[1] !== domain) return `Email must end in @${domain}`;
    if (!STUDENT_ID_RE.test(r.studentId)) return "Student ID must be 5 to 9 digits";
    if (r.firstName === "" || r.lastName === "") return "Missing first or last name";
    if (!/^(9|10|11|12)$/.test(r.gradeText)) return "Grade must be 9, 10, 11 or 12";
    if ((emailCount.get(r.email) ?? 0) > 1) return "Email appears more than once in the file";
    if ((idCount.get(r.studentId) ?? 0) > 1) return "Student ID appears more than once in the file";
    const owner = byStudentId.get(r.studentId);
    if (owner !== undefined && owner !== r.email) return "Student ID already belongs to another student";
    return null;
  };

  const bad: RosterDiff["bad"] = [];
  const good: { rec: RosterRecord; present: boolean; fields: string[] }[] = [];
  for (const r of raw) {
    const reason = reasonFor(r);
    if (reason) { bad.push({ row: r.ord, reason }); continue; }
    const prev = roster.get(r.email);
    const grade = Number(r.gradeText);
    const fields: string[] = [];
    if (prev) {
      if (prev.studentId !== r.studentId) fields.push("student_id");
      if (prev.firstName !== r.firstName) fields.push("first_name");
      if (prev.lastName !== r.lastName) fields.push("last_name");
      if (prev.preferredName !== r.preferredName) fields.push("preferred_name");
      if (prev.gradeLevel !== grade) fields.push("grade_level");
      if (!prev.active) fields.push("active");
    }
    good.push({
      present: !!prev, fields,
      rec: {
        email: r.email, studentId: r.studentId, firstName: r.firstName, lastName: r.lastName,
        preferredName: r.preferredName, gradeLevel: grade, active: true, source: "csv", importBatch: batchId,
        slipSchoolYear: prev?.slipSchoolYear ?? null,
      },
    });
  }
  good.sort((x, y) => cmp(x.rec.email, y.rec.email));

  const stagedEmails = new Set(raw.map((r) => r.email).filter((e) => e !== ""));
  const deactivated = [...roster.values()]
    .filter((r) => r.active && !stagedEmails.has(r.email))
    .map((r) => r.email).sort(cmp);
  const fresh = good.filter((g) => !g.present).map((g) => g.rec.email);
  const changed = good.filter((g) => g.present && g.fields.length > 0)
    .map((g) => ({ email: g.rec.email, fields: g.fields }));
  const unchanged = good.filter((g) => g.present && g.fields.length === 0).length;

  const body = { new: fresh, changed, unchanged, deactivated, bad };
  const diff: RosterDiff = { ...body, hash: hashOf(JSON.stringify(body)) };
  if (dryRun) return { diff, next: null };

  if (diffHash !== diff.hash) {
    throw new DataRejection(409, "The roster changed since you previewed it. Preview it again before importing.");
  }
  if (bad.length > 0) throw new DataRejection(422, "Fix the rows marked in the preview before importing.");

  const next = new Map(roster);
  for (const g of good) if (!g.present || g.fields.length > 0) next.set(g.rec.email, g.rec);
  for (const email of deactivated) next.set(email, { ...next.get(email)!, active: false });
  return { diff: { ...diff, batch: batchId }, next: [...next.values()] };
}

/** The shape roster_student_id_check allows for a real (non-backfill) student. */
const STUDENT_ID_RE = /^[0-9]{5,9}$/;
