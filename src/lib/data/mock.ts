// In-memory backend with realistic seed data. Survives HMR via globalThis.
// This is what every page runs on until DATA_BACKEND=supabase exists.

import type {
  Account, Announcement, AsbMessage, AsbTask, AuditEvent, ClubSubmission, EventPlan, GradeLevel,
  HoursEntry, HoursRequest, Opportunity, OpportunityEvent, OpportunitySeries,
  OpportunityStatus, OpportunityWithCounts, PaperworkItem, ResolvedSignup, SafeClub, SchoolDate,
  ShiftTemplate, Signup, Leaderboard, StudentMessage, StudentProfile, StudentSummary, TriageCard, TriageDecision,
  TriageHistoryEntry,
} from "../types";
import { DEFAULT_SHIFT_LOCATION } from "../types";
import type { DataAPI } from "./index";
import {
  daysBetweenSchoolDates, expandSchedule, expandScheduleDates, opportunityScheduleSchema,
  schoolDateOf, schoolDateSchema, schoolTimeOf, schoolWallClockToInstant, shiftDateBy,
  shiftTemplateSchema,
} from "../opportunities";
import { buildLeaderboard, buildTriageCards, earnedEntries } from "./derive";
import { DataRejection } from "./errors";
import { SEED_CLUBS } from "./seed/clubs";
import { SEED_STAFF, SEED_STUDENTS, SEED_HOURS } from "./seed/roster";
import { randomBytes, scryptSync } from "crypto";

/** Raised by a write action when its target row doesn't exist, so callers
 *  can tell "nothing to do" (a real 404) apart from an unstructured 500.
 *  `status` gives a future caller a stable way to special-case it;
 *  anything that doesn't know about this class still sees a normal Error
 *  with a clear message. */
export class NotFoundError extends Error {
  status = 404;
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Today's calendar date in America/Los_Angeles, as "YYYY-MM-DD".
 *  `new Date().toISOString().slice(0, 10)` reads the UTC calendar date, which
 *  rolls over to tomorrow at 5pm/4pm Pacific (PDT/PST) — 7-8 hours before the
 *  Pacific day actually ends. Announcement expiry/active-window comparisons
 *  against that UTC date were expiring things a day early every evening.
 *  Intl.DateTimeFormat (not hand-rolled UTC-offset math) keeps this correct
 *  across the DST transition. Lives here rather than supabase.ts so the
 *  Supabase backend can import it without mock.ts importing anything back —
 *  supabase.ts pulls this one function in; see its listAnnouncements. */
export function pacificToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// Sync scrypt, matching password.ts's format exactly — used only to seed the
// two dev admin accounts at module load, where an async hash would require
// making store() itself async across every caller.
function seedPasswordHash(password: string): string {
  const N = 16384, r = 8, p = 1;
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N, r, p, maxmem: 128 * N * r * 2 });
  return `scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${key.toString("hex")}`;
}

interface Store {
  accounts: Map<string, Account>;
  /** The plan Mr. Pham thinks of ("Homecoming setup"). Mirrors
   *  `public.opportunity_events` from migration 0013. Every Opportunity points
   *  at exactly one of these; the seed below wraps each of its shifts in its
   *  own single-shift event, which is precisely what the migration's backfill
   *  does for every row that predates the model. */
  events: OpportunityEvent[];
  /** The repeat rule plus the template it stamps out. Mirrors
   *  `public.opportunity_series`. Deleting one never deletes the occurrences
   *  it produced (`series_id` is `on delete set null` in the migration), so
   *  the mock clears `seriesId` rather than dropping shifts. */
  series: OpportunitySeries[];
  opportunities: Opportunity[];
  signups: Signup[];
  hours: HoursEntry[];
  hoursRequests: HoursRequest[];
  clubs: ClubSubmission[];
  audit: AuditEvent[];
  tasks: AsbTask[];
  messages: AsbMessage[];
  paperwork: PaperworkItem[];
  announcements: Announcement[];
  studentMessages: StudentMessage[];
  /** email -> registration-time profile (grade, student ID, ASB period,
   *  officer seat). The only place any of that is stored. */
  studentProfiles: Map<string, StudentProfile>;
  /** Email -> full name for every real person loaded by the one-time
   *  db.importRoster() call (see /admin/import), independent of whether
   *  they've registered or ever earned hours. Merged into listStudents()
   *  above signups/hours (a name snapshot on an old signup or hours row can
   *  be stale — a historical import row's student_name has even been seen
   *  holding an email address), so a real staff member or student with zero
   *  activity still shows up instead of being invisible until their first
   *  shift, and the roster's name wins over a stale one. Matches
   *  supabase.ts's listStudents, where the `students` table is applied last
   *  for the same reason. A live registered account's name still wins over
   *  the roster import, since that's the freshest source of truth. */
  importedPeople: Map<string, string>;
  /** Triage card id -> the decision already taken, so it never re-asks. */
  triageDecisions: Map<string, "yes" | "no">;
  /** Triage card id -> ISO timestamp it resurfaces at, set by the deck's
   *  "remind me later" gesture. Same deterministic-id trick as
   *  triageDecisions: once `until` passes, listTriageCards stops filtering
   *  it and the card (re-derived from live state, same id) reappears. */
  triageSnoozedUntil: Map<string, string>;
  /** The day's resolved triage decisions, newest first — undo/history
   *  timeline data. `revert` is deliberately not part of the shared
   *  TriageHistoryEntry type: it's this backend's private note on exactly
   *  what a revert of this specific row has to touch. */
  triageHistory: TriageHistoryRow[];
  seq: number;
  /** Events and series mint from their OWN counter, deliberately not `seq`.
   *  Sharing one would have shifted every seeded opportunity/signup/hours id
   *  by however many parent events the seed now creates — and the seeded
   *  signups, audit rows and hours entries all reference those ids. A second
   *  counter keeps every pre-existing id byte-identical. */
  planSeq: number;
}

/** Exactly what each triage decision changed, so undo restores that instead
 *  of guessing at "the opposite" — attendance's before-state is null, not
 *  false, and a batch club decision has to name which clubs it touched so a
 *  later revert doesn't stomp ones some other admin has since re-reviewed. */
type TriageRevertData =
  | { kind: "attendance"; signupId: string }
  | { kind: "hours_request"; requestId: string; awardedHoursEntryId: string | null }
  | { kind: "staffing"; cardId: string }
  | { kind: "clubs_batch"; clubIds: string[] }
  | { kind: "snooze"; cardId: string };

interface TriageHistoryRow extends TriageHistoryEntry {
  revert: TriageRevertData;
}

function triageKindFromCardId(cardId: string): TriageCard["kind"] {
  if (cardId.startsWith("hoursreq:")) return "hours_request";
  if (cardId.startsWith("att:")) return "attendance";
  if (cardId.startsWith("staff:")) return "staffing";
  return "club_review"; // only "clubs:pending" is left
}

function recordTriageHistory(
  s: Store, sessionId: string, cardId: string, decision: TriageDecision,
  summary: string, actor: string, revert: TriageRevertData,
): string {
  const entry: TriageHistoryRow = {
    id: id(s, "th"), sessionId, cardId, kind: triageKindFromCardId(cardId), decision, summary, actor,
    at: new Date().toISOString(), revertedAt: null, revertedBy: null, revertBlockedReason: null, revert,
  };
  s.triageHistory.unshift(entry);
  return entry.id;
}

/** The inverse of exactly what resolveTriageCard did for this one entry —
 *  restoring the pre-decision state, not just flipping the decision (an
 *  attendance card's pre-decision state is `null`, not `false`). Refuses
 *  rather than guesses when the underlying record has moved on since (some
 *  other admin already changed it further) so undo can never silently stomp
 *  a newer, unrelated change. */
async function revertOneTriageEntry(
  s: Store, entry: TriageHistoryRow, actor: string,
): Promise<{ ok: boolean; message: string }> {
  if (entry.revertedAt) return { ok: false, message: "Already undone." };
  const r = entry.revert;

  if (r.kind === "attendance") {
    const su = s.signups.find((x) => x.id === r.signupId);
    if (!su) return { ok: false, message: "That signup no longer exists." };
    if (su.attended !== (entry.decision === "yes")) {
      return { ok: false, message: "Attendance has changed since — undo it by hand instead." };
    }
    su.attended = null;
    s.hours = s.hours.filter((h) => h.signupId !== r.signupId);
    log(s, actor, "triage.undo", "signup", r.signupId, `Undid attendance decision for ${su.studentName}`);
  } else if (r.kind === "hours_request") {
    const req = s.hoursRequests.find((x) => x.id === r.requestId);
    if (!req) return { ok: false, message: "That request no longer exists." };
    const decidedStatus = entry.decision === "yes" ? "approved" : "denied";
    if (req.status !== decidedStatus) {
      return { ok: false, message: "That request has changed since — undo it by hand instead." };
    }
    req.status = "pending";
    req.resolvedAt = null;
    req.resolvedBy = null;
    if (r.awardedHoursEntryId) s.hours = s.hours.filter((h) => h.id !== r.awardedHoursEntryId);
    log(s, actor, "triage.undo", "hours_request", r.requestId,
      `Undid ${decidedStatus} decision for ${req.studentName}'s ${req.hours}h request`);
  } else if (r.kind === "staffing") {
    if (!s.triageDecisions.has(r.cardId)) return { ok: false, message: "Already back in the queue." };
    s.triageDecisions.delete(r.cardId);
    log(s, actor, "triage.undo", "triage_card", r.cardId, "Undid staffing decision — back in the queue");
  } else if (r.kind === "clubs_batch") {
    const decidedStatus = entry.decision === "yes" ? "approved" : "deferred";
    let reverted = 0;
    for (const clubId of r.clubIds) {
      const c = s.clubs.find((x) => x.id === clubId);
      if (!c || c.reviewStatus !== decidedStatus) continue; // moved on since — don't stomp it
      c.reviewStatus = "pending";
      c.reviewedBy = null;
      c.reviewedAt = null;
      reverted += 1;
    }
    if (reverted === 0) return { ok: false, message: "Those club files have all changed since — nothing to undo." };
    log(s, actor, "triage.undo", "club", "batch", `Undid batch club decision — ${reverted} file(s) back to pending`);
  } else {
    if (!s.triageSnoozedUntil.has(r.cardId)) return { ok: false, message: "Already back in the queue." };
    s.triageSnoozedUntil.delete(r.cardId);
    log(s, actor, "triage.undo", "triage_card", r.cardId, "Undid snooze — back in the queue");
  }

  entry.revertedAt = new Date().toISOString();
  entry.revertedBy = actor;
  return { ok: true, message: "Undone." };
}

function id(s: Store, prefix: string) {
  s.seq += 1;
  return `${prefix}_${s.seq.toString(36).padStart(4, "0")}`;
}

/** Id for a parent event ("ev") or a series ("sr") — see Store.planSeq. */
function planId(s: Store, prefix: "ev" | "sr") {
  s.planSeq += 1;
  return `${prefix}_${s.planSeq.toString(36).padStart(4, "0")}`;
}

/**
 * The single-shift parent event that migration 0013 backfills for a shift
 * which arrived without one. Field for field the same projection the SQL
 * does: title -> name, description -> welcome_message, category and color
 * carried over, and an empty location falling back to Room 803.
 *
 * The migration reuses the opportunity's own uuid as the event id because
 * that made the SQL backfill a two-statement no-mapping-table operation. The
 * mock has no historical rows to backfill (it reseeds from scratch on every
 * cold start), so it mints a distinct `ev_` id instead — that way an
 * opportunity id can never be mistaken for an event id by a caller that mixes
 * the two up. The SHAPE is identical, which is what has to agree.
 */
function wrapEvent(
  s: Store,
  o: Pick<Opportunity, "title" | "description" | "category" | "location" | "color" | "createdBy" | "createdAt">,
): OpportunityEvent {
  const ev: OpportunityEvent = {
    id: planId(s, "ev"),
    name: o.title,
    welcomeMessage: o.description,
    category: o.category,
    defaultLocation: o.location.trim() === "" ? DEFAULT_SHIFT_LOCATION : o.location,
    color: o.color,
    createdBy: o.createdBy,
    createdAt: o.createdAt,
  };
  s.events.push(ev);
  return ev;
}

const ADMIN = "phamma@esuhsd.org";
export const DEMO_STUDENT = "atran12@students.esuhsd.org";
/** Documented demo-only fallback (see .env.example); students are unprivileged. */
export const DEMO_STUDENT_PASSWORD = "asb-demo-student";

function seed(): Store {
  const s: Store = {
    accounts: new Map(),
    events: [], series: [],
    opportunities: [], signups: [], hours: [], hoursRequests: [], clubs: [], audit: [],
    tasks: [], messages: [], paperwork: [],
    announcements: [], studentMessages: [], studentProfiles: new Map(), triageDecisions: new Map(),
    triageSnoozedUntil: new Map(), triageHistory: [], importedPeople: new Map(),
    seq: 1000, planSeq: 2000,
  };
  // Seeded logins, so localhost and Vercel previews are click-through without
  // registering. Mock backend only — never happens against Supabase.
  // Staff/admin passwords come from MOCK_STAFF_PASSWORD. Locally (NODE_ENV !==
  // "production") an unset value falls back to the dev-only "asb-dev"; on a
  // deployed preview it does not, because a public preview URL plus a
  // password in this repo would hand out admin. No password, no staff logins.
  const now = "2026-08-20T09:00:00Z";
  const staffPassword = process.env.MOCK_STAFF_PASSWORD?.trim()
    || (process.env.NODE_ENV === "production" ? null : "asb-dev");
  if (staffPassword) {
    const staffHash = seedPasswordHash(staffPassword);
    const adminEmails = new Set((process.env.ADMIN_EMAILS ?? "")
      .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));
    adminEmails.add(ADMIN); // Mr. Pham always gets a seeded admin login.
    if (!process.env.ADMIN_EMAILS) adminEmails.add("imjoshuahwang@gmail.com");
    for (const email of adminEmails) {
      s.accounts.set(email, {
        email, name: email === ADMIN ? "Mr. Pham" : email === "imjoshuahwang@gmail.com" ? "Joshua Hwang" : email.split("@")[0],
        passwordHash: staffHash, role: "admin", sessionGeneration: 1, status: "active", createdAt: now, updatedAt: now,
      });
    }
    // One seeded non-admin staff login, so the staff-vs-admin split (admin
    // shell yes, super-admin panels no) is clickable without registering.
    s.accounts.set("advisor@esuhsd.org", {
      email: "advisor@esuhsd.org", name: "Dana Advisor", passwordHash: staffHash,
      role: "staff", sessionGeneration: 1, status: "active", createdAt: now, updatedAt: now,
    });
  } else {
    console.warn("[mock] MOCK_STAFF_PASSWORD is unset; no staff/admin logins were seeded.");
  }
  // Demo student login (fake person, profile seeded below). Not privileged,
  // so it may fall back to a documented demo password.
  s.accounts.set(DEMO_STUDENT, {
    email: DEMO_STUDENT, name: "Alex Tran",
    passwordHash: seedPasswordHash(process.env.MOCK_STUDENT_PASSWORD?.trim() || DEMO_STUDENT_PASSWORD),
    role: "student", sessionGeneration: 1, status: "active", createdAt: now, updatedAt: now,
  });
  // Each seeded shift is wrapped in its own single-shift parent event, with
  // bonusHours 0 and no series — the same one-to-one wrap (never a merge)
  // that migration 0013 performs on the real table. `id(s, "op")` still runs
  // first-and-only from the shared `seq`, so every seeded opportunity id is
  // exactly what it was before parent events existed and the signups below
  // still point at the right shifts.
  const op = (
    o: Omit<Opportunity, "id" | "createdAt" | "createdBy" | "eventId" | "seriesId" | "bonusHours">,
  ): Opportunity => {
    const createdAt = "2026-08-20T09:00:00Z";
    const parent = wrapEvent(s, { ...o, createdBy: ADMIN, createdAt });
    const full: Opportunity = {
      ...o, id: id(s, "op"), createdBy: ADMIN, createdAt,
      eventId: parent.id, seriesId: null, bonusHours: 0,
    };
    s.opportunities.push(full);
    return full;
  };
  const past = op({
    title: "Welcome Week Setup", location: "Quad", category: "Events",
    description: "Tables, canopies and the ASB banner before first bell.",
    startsAt: "2026-08-21T14:30:00Z", endsAt: "2026-08-21T17:00:00Z",
    capacity: 6, hoursValue: 3, color: "#e8590c", status: "closed",
  });
  const tue = op({
    title: "After-School Help — Mr. Pham", location: "Room 803", category: "Workroom",
    description: "General ASB workroom help: prep for Club Rush, poster hanging, whatever the day needs. Check in with Mr. Pham when you arrive.",
    startsAt: "2026-08-25T22:40:00Z", endsAt: "2026-08-26T00:30:00Z",
    capacity: 8, hoursValue: 2, color: "#2c3e50", status: "open",
  });
  op({
    title: "After-School Help — Mr. Pham", location: "Room 803", category: "Workroom",
    description: "General ASB workroom help. Check in with Mr. Pham when you arrive.",
    startsAt: "2026-08-26T22:40:00Z", endsAt: "2026-08-27T00:30:00Z",
    capacity: 8, hoursValue: 2, color: "#2c3e50", status: "open",
  });
  op({
    title: "After-School Help — Mr. Pham", location: "Room 803", category: "Workroom",
    description: "General ASB workroom help. Check in with Mr. Pham when you arrive.",
    startsAt: "2026-08-27T22:40:00Z", endsAt: "2026-08-28T00:30:00Z",
    capacity: 8, hoursValue: 2, color: "#2c3e50", status: "open",
  });
  op({
    title: "Club Rush Setup", location: "Quad", category: "Club support",
    description: "Set up tables and signage for Club Rush before lunch. Report to the ASB table at the top of the quad.",
    startsAt: "2026-08-28T18:30:00Z", endsAt: "2026-08-28T20:00:00Z",
    capacity: 12, hoursValue: 1.5, color: "#e8590c", status: "open",
  });
  op({
    title: "HOCO Poster Painting", location: "Room 803", category: "Events",
    description: "Paint hallway posters for Homecoming week. Bring clothes you can get paint on.",
    startsAt: "2026-09-02T22:40:00Z", endsAt: "2026-09-03T00:40:00Z",
    capacity: 10, hoursValue: 2, color: "#9c36b5", status: "open",
  });
  const game = op({
    title: "Football Game Concessions", location: "Snack Shack", category: "Athletics",
    description: "Run the snack shack during the home opener. Two shifts rotate; you get a break at halftime.",
    startsAt: "2026-08-29T00:00:00Z", endsAt: "2026-08-29T04:00:00Z",
    capacity: 6, hoursValue: 4, color: "#2f9e44", status: "open",
  });
  op({
    title: "Homecoming Dance Cleanup", location: "Gym", category: "Events",
    description: "Draft — date pending facilities confirmation.",
    startsAt: "2026-09-27T05:00:00Z", endsAt: "2026-09-27T07:00:00Z",
    capacity: 15, hoursValue: 2, color: "#1971c2", status: "draft",
  });

  // Demo students (fake names on purpose — never seed real students).
  const roster: [string, string, GradeLevel | null][] = [
    ["atran12@students.esuhsd.org", "Alex Tran", 12],
    ["blee34@students.esuhsd.org", "Bailey Lee", 11],
    ["cnguyen56@students.esuhsd.org", "Casey Nguyen", 12],
    ["dpatel78@students.esuhsd.org", "Devan Patel", 10],
    ["egarcia90@students.esuhsd.org", "Elena Garcia", 11],
    ["fkim11@students.esuhsd.org", "Felix Kim", 9],
    ["gsingh22@students.esuhsd.org", "Gia Singh", 9],
    ["hchavez33@students.esuhsd.org", "Hugo Chavez-Reyes", null],
  ];
  for (const [email, , grade] of roster) {
    if (!grade) continue;
    s.studentProfiles.set(email, {
      email, gradeLevel: grade, studentId: null, asbPeriod: null,
      officerScope: "none", officerRole: null,
    });
  }
  // Fill the football game (6 confirmed + 2 waitlist) to demo capacity.
  roster.forEach(([email, name], i) => {
    s.signups.push({
      id: id(s, "su"), opportunityId: game.id, studentEmail: email, studentName: name,
      state: "active", attended: null, wantsReminder: i % 2 === 0,
      createdAt: `2026-08-21T0${i}:15:00Z`,
    });
  });
  // The past event's roster is deliberately un-marked: attendance is what the
  // triage deck exists to clear, so the seed has to have some waiting.
  roster.slice(0, 4).forEach(([email, name], i) => {
    s.signups.push({
      id: id(s, "su"), opportunityId: past.id, studentEmail: email, studentName: name,
      state: "active", attended: null, wantsReminder: false,
      createdAt: `2026-08-19T1${i}:00:00Z`,
    });
  });
  // A couple of signups on the Tuesday shift.
  for (const [email, name] of roster.slice(0, 3)) {
    s.signups.push({
      id: id(s, "su"), opportunityId: tue.id, studentEmail: email, studentName: name,
      state: "active", attended: null, wantsReminder: false, createdAt: "2026-08-22T16:00:00Z",
    });
  }
  // Existing earned hours so My Hours and the leaderboard have shape.
  const earned: [string, string, number, string][] = [
    ["atran12@students.esuhsd.org", "Alex Tran", 6, "Welcome Week setup"],
    ["blee34@students.esuhsd.org", "Bailey Lee", 4, "Freshman orientation"],
    ["cnguyen56@students.esuhsd.org", "Casey Nguyen", 9.5, "Summer inventory + orientation"],
    ["dpatel78@students.esuhsd.org", "Devan Patel", 2, "Poster run"],
    ["egarcia90@students.esuhsd.org", "Elena Garcia", 3, "Office help"],
  ];
  for (const [email, name, hours, note] of earned) {
    s.hours.push({
      id: id(s, "hr"), studentEmail: email, studentName: name, hours, note,
      source: "admin_manual", createdBy: ADMIN, createdAt: "2026-08-15T20:00:00Z",
    });
  }

  // The real 26-27 club roster (46 rows from the district's Google Form —
  // see seed/clubs.ts for sourcing and why presidentPhone/presidentEmail are
  // placeholders rather than the real personal numbers/emails from the
  // sheet). Last few are left "pending" so the triage deck's club-review
  // card has something to show on a fresh dev server.
  SEED_CLUBS.forEach((c, i) => {
    const pending = i >= SEED_CLUBS.length - 3;
    s.clubs.push({
      id: id(s, "cl"), clubName: c.clubName, category: c.category, advisor1: c.advisor1, advisor2: c.advisor2,
      presidentName: c.presidentName, presidentPhone: "on file", presidentEmail: "on file",
      clubEmail: c.clubEmail, socialHandle: c.socialHandle,
      meetingSchedule: c.meetingSchedule, meetingLocation: c.meetingLocation,
      submittedBy: c.submittedBy, schoolYear: "2026-27", createdAt: c.createdAt,
      reviewStatus: pending ? "pending" : "approved",
      reviewedBy: pending ? null : ADMIN,
      reviewedAt: pending ? null : "2026-08-21T12:00:00Z",
    });
  });

  const seededAudit: [string, string, string, string, string][] = [
    ["opportunity.create", "opportunity", game.id, `Created "${game.title}" (${game.capacity} spots)`, "2026-08-20T09:05:00Z"],
    ["hours.adjust", "hours", "seed", "+9.5h for Casey Nguyen — Summer inventory + orientation", "2026-08-15T20:00:00Z"],
    ["club.submit", "club", "seed", "Club form filed: Aerospace and Rocketry Club", "2026-08-20T12:00:00Z"],
  ];
  for (const [action, entity, entityId, detail, at] of seededAudit) {
    s.audit.push({ id: id(s, "au"), actor: ADMIN, action, entity, entityId, detail, at });
  }
  s.audit.sort((a, b) => b.at.localeCompare(a.at));

  for (const body of [
    "Club Rush is Friday at lunch in the quad.",
    "Homecoming ticket sales open Monday at the student store.",
  ]) {
    s.announcements.push({
      id: id(s, "an"), body, activeUntil: null,
      createdBy: ADMIN, createdAt: "2026-08-24T16:00:00Z", kind: "info",
    });
  }
  s.tasks.push(
    { id: id(s, "task"), title: "Confirm spirit-week themes", stage: "backlog", event: "Homecoming", assignee: null, createdBy: ADMIN, createdAt: "2026-08-21T16:00:00Z" },
    { id: id(s, "task"), title: "Hang HOCO posters", stage: "in_progress", event: "Homecoming", assignee: "Underclassmen team", createdBy: ADMIN, createdAt: "2026-08-22T16:00:00Z" },
    { id: id(s, "task"), title: "Review rally run of show", stage: "review", event: "Rallies", assignee: "Rally committee", createdBy: ADMIN, createdAt: "2026-08-23T16:00:00Z" },
  );
  s.messages.push({ id: id(s, "msg"), channel: "mr-pham", body: "Homecoming poster plan is ready for review.", author: "Gatsby", createdAt: "2026-08-25T18:00:00Z" });
  return s;
}

const g = globalThis as unknown as { __asbStore?: Store };
function store(): Store {
  if (!g.__asbStore) g.__asbStore = seed();
  return g.__asbStore;
}

function log(s: Store, actor: string, action: string, entity: string, entityId: string, detail: string) {
  s.audit.unshift({ id: id(s, "au"), actor, action, entity, entityId, detail, at: new Date().toISOString() });
}

function resolve(s: Store, opportunityId: string): ResolvedSignup[] {
  const opp = s.opportunities.find((o) => o.id === opportunityId);
  const cap = opp?.capacity ?? 0;
  const active = s.signups
    .filter((x) => x.opportunityId === opportunityId && x.state === "active")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return active.map((x, i) => ({
    ...x,
    slot: i < cap ? "confirmed" : "waitlist",
    position: i < cap ? i + 1 : i - cap + 1,
  }));
}

function withCounts(s: Store, o: Opportunity): OpportunityWithCounts {
  const r = resolve(s, o.id);
  const confirmed = r.filter((x) => x.slot === "confirmed").length;
  const waitlist = r.length - confirmed;
  return { ...o, confirmedCount: confirmed, waitlistCount: waitlist, spotsLeft: Math.max(0, o.capacity - confirmed) };
}

// ---------------------------------------------------------------------------
// Parent events, series, and recurrence
//
// Every date calculation below goes through src/lib/opportunities. There is
// deliberately no date arithmetic in this file: the planner's preview and the
// rows that get saved have to come from the same expander or they can disagree,
// and "the preview showed me four Tuesdays and it made five" is exactly the
// bug the shared module exists to make impossible.
// ---------------------------------------------------------------------------

/** An event plus its series and its dated shifts, counts included. */
function planFor(s: Store, ev: OpportunityEvent, includeHidden = true): EventPlan {
  return {
    event: ev,
    series: s.series
      .filter((x) => x.eventId === ev.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    shifts: s.opportunities
      .filter((o) => o.eventId === ev.id)
      // Same visibility rule as listOpportunities, so a student can never see
      // a shift through the event page that the board would have hidden.
      .filter((o) => (includeHidden ? true : o.status === "open" || o.status === "closed"))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((o) => withCounts(s, o)),
  };
}

/** A brand-new shift record. Builds only — the caller decides when (and
 *  whether) it reaches the store, which is what makes createEventPlan atomic. */
function buildShift(
  s: Store,
  input: {
    eventId: string; seriesId: string | null; template: ShiftTemplate;
    startsAt: string; endsAt: string; status: OpportunityStatus;
    publishAt: string | null; imageUrl: string | null;
    color: string; category: string; createdBy: string; createdAt: string;
  },
): Opportunity {
  return {
    id: id(s, "op"),
    title: input.template.title,
    description: input.template.description,
    location: input.template.location,
    category: input.category,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    capacity: input.template.capacity,
    hoursValue: input.template.hoursValue,
    color: input.color,
    imageUrl: input.imageUrl,
    status: input.status,
    publishAt: input.publishAt,
    createdBy: input.createdBy,
    createdAt: input.createdAt,
    eventId: input.eventId,
    seriesId: input.seriesId,
    bonusHours: input.template.bonusHours,
  };
}

/** The template an existing shift represents. `durationMinutes` is ELAPSED
 *  time, matching expandSchedule: a two-hour shift is two real hours even on
 *  the weekend the clocks move. */
function templateOf(o: Opportunity): ShiftTemplate {
  const elapsed = new Date(o.endsAt).getTime() - new Date(o.startsAt).getTime();
  return {
    title: o.title,
    description: o.description,
    location: o.location,
    startTime: schoolTimeOf(o.startsAt),
    durationMinutes: Math.max(1, Math.round(elapsed / 60_000)),
    capacity: o.capacity,
    hoursValue: o.hoursValue,
    bonusHours: o.bonusHours,
  };
}

/** Applies a partial template to a shift IN PLACE. A start-time or duration
 *  change keeps the shift on its own date and re-resolves the wall clock, so
 *  "move it to 4pm" moves every occurrence to 4pm local rather than shifting
 *  them all by a fixed number of milliseconds across a DST boundary. */
function applyTemplate(o: Opportunity, patch: Partial<ShiftTemplate>) {
  if (patch.title !== undefined) o.title = patch.title;
  if (patch.description !== undefined) o.description = patch.description;
  if (patch.location !== undefined) o.location = patch.location;
  if (patch.capacity !== undefined) o.capacity = patch.capacity;
  if (patch.hoursValue !== undefined) o.hoursValue = patch.hoursValue;
  if (patch.bonusHours !== undefined) o.bonusHours = patch.bonusHours;
  if (patch.startTime === undefined && patch.durationMinutes === undefined) return;
  const current = templateOf(o); // read the old date/time BEFORE overwriting
  const startsAt = schoolWallClockToInstant(
    schoolDateOf(o.startsAt), patch.startTime ?? current.startTime,
  );
  const minutes = patch.durationMinutes ?? current.durationMinutes;
  o.startsAt = startsAt.toISOString();
  o.endsAt = new Date(startsAt.getTime() + minutes * 60_000).toISOString();
}

/** The same schedule, every date moved by the same whole-day delta. Used by
 *  copyEvent so the copy's repeat rule describes the copy's dates rather than
 *  the original's. Written as an exhaustive switch rather than one spread so
 *  each branch produces a single concrete schedule type. */

/** The earliest date any of these rules lands on, or null if there are none. */
function earliestScheduleDate(list: OpportunitySeries[]): SchoolDate | null {
  return list.flatMap((sr) => expandScheduleDates(sr.schedule)).sort()[0] ?? null;
}

export const mockDb: DataAPI = {
  async getAccount(email) {
    return store().accounts.get(email.trim().toLowerCase()) ?? null;
  },
  async createAccount({ email, name, passwordHash, role }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    if (s.accounts.has(normalized)) throw new Error("An account with that email already exists.");
    const now = new Date().toISOString();
    const account: Account = {
      email: normalized, name, passwordHash, role, sessionGeneration: 1, status: "active", createdAt: now, updatedAt: now,
    };
    s.accounts.set(normalized, account);
    log(s, normalized, "account.create", "account", normalized, `Account created: ${name}`);
    return account;
  },
  async setAccountPassword({ email, passwordHash, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const existing = s.accounts.get(normalized);
    if (!existing) throw new Error("No account found for that email.");
    s.accounts.set(normalized, {
      ...existing,
      passwordHash,
      sessionGeneration: existing.sessionGeneration + 1,
      updatedAt: new Date().toISOString(),
    });
    log(s, actor, "account.password_reset", "account", normalized, `Password reset for ${existing.name}`);
  },
  async setAccountStatus({ email, status, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const existing = s.accounts.get(normalized);
    if (!existing) throw new Error("No account found for that email.");
    if (existing.status === status) return; // no-op, nothing to log
    s.accounts.set(normalized, { ...existing, status, updatedAt: new Date().toISOString() });
    const verb = status === "active" ? "restored" : status === "deactivated" ? "deactivated" : "deleted";
    log(s, actor, "account.status", "account", normalized, `${existing.name} ${verb} (was ${existing.status})`);
  },
  async permanentlyDeleteStudent({ email, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const existing = s.accounts.get(normalized);
    if (!existing) throw new Error("No account found for that email.");

    const signupIds = new Set(s.signups.filter((signup) => signup.studentEmail === normalized).map((signup) => signup.id));
    const requestIds = new Set(s.hoursRequests.filter((request) => request.studentEmail === normalized).map((request) => request.id));
    const hourIds = new Set(s.hours.filter((entry) => entry.studentEmail === normalized).map((entry) => entry.id));
    s.studentMessages = s.studentMessages.filter((message) => message.studentEmail !== normalized);
    s.hours = s.hours.filter((entry) => entry.studentEmail !== normalized);
    s.hoursRequests = s.hoursRequests.filter((request) => request.studentEmail !== normalized);
    s.signups = s.signups.filter((signup) => signup.studentEmail !== normalized);
    s.studentProfiles.delete(normalized);
    s.importedPeople.delete(normalized);
    s.accounts.delete(normalized);
    s.triageHistory = s.triageHistory.filter((entry) =>
      !signupIds.has(entry.revert.kind === "attendance" ? entry.revert.signupId : "")
      && !requestIds.has(entry.revert.kind === "hours_request" ? entry.revert.requestId : "")
      && !hourIds.has(entry.revert.kind === "hours_request" ? entry.revert.awardedHoursEntryId ?? "" : ""),
    );
    for (const key of s.triageDecisions.keys()) {
      if ([...signupIds].some((id) => key === `att:${id}`) || [...requestIds].some((id) => key === `hoursreq:${id}`)) {
        s.triageDecisions.delete(key);
      }
    }
    s.audit = s.audit.filter((entry) =>
      entry.actor !== normalized
      && entry.entityId !== normalized
      && !signupIds.has(entry.entityId)
      && !requestIds.has(entry.entityId)
      && !hourIds.has(entry.entityId),
    );
    log(s, actor, "student.permanently_deleted", "student", "permanently-deleted", "A student record was permanently deleted");
  },
  async setAccountName({ email, name, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const trimmed = name.trim();
    // Works even for a roster-only person with no login account yet — this
    // is also the fix for a typo'd import, not just a registered account.
    const existing = s.accounts.get(normalized);
    if (existing) {
      s.accounts.set(normalized, { ...existing, name: trimmed, updatedAt: new Date().toISOString() });
    }
    s.importedPeople.set(normalized, trimmed);
    log(s, actor, "account.rename", "account", normalized,
      `Renamed to ${trimmed}${existing ? ` (was ${existing.name})` : ""}`);
  },
  async renameStudentEmail({ oldEmail, newEmail, actor }) {
    const s = store();
    const from = oldEmail.trim().toLowerCase();
    const to = newEmail.trim().toLowerCase();
    if (from === to) return;
    const existing = s.accounts.get(from);
    if (!existing) throw new Error("No account found for that email.");
    if (s.accounts.has(to)) throw new Error("An account with that email already exists.");
    s.accounts.delete(from);
    s.accounts.set(to, { ...existing, email: to, updatedAt: new Date().toISOString() });
    const profile = s.studentProfiles.get(from);
    if (profile) {
      s.studentProfiles.delete(from);
      s.studentProfiles.set(to, { ...profile, email: to });
    }
    const importedName = s.importedPeople.get(from);
    if (importedName !== undefined) {
      s.importedPeople.delete(from);
      s.importedPeople.set(to, importedName);
    }
    for (const su of s.signups) if (su.studentEmail === from) su.studentEmail = to;
    for (const h of s.hours) if (h.studentEmail === from) h.studentEmail = to;
    for (const r of s.hoursRequests) if (r.studentEmail === from) r.studentEmail = to;
    for (const m of s.studentMessages) if (m.studentEmail === from) m.studentEmail = to;
    log(s, actor, "account.email_change", "account", to, `Email changed from ${from} to ${to}`);
  },

  async listOpportunities(opts) {
    const s = store();
    return s.opportunities
      .filter((o) => (opts?.includeHidden ? true : o.status === "open" || o.status === "closed"))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((o) => withCounts(s, o));
  },
  async getOpportunity(oid) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    return o ? withCounts(s, o) : null;
  },
  async createOpportunity(input) {
    const s = store();
    const { eventId, seriesId, bonusHours, ...rest } = input;
    const createdAt = new Date().toISOString();
    // An omitted eventId is the LEGACY path — the admin quick-add form and the
    // Gatsby `create_event` action know nothing about parent events. Wrapping
    // the shift in its own single-shift event here is the running-app twin of
    // what migration 0013 does to the rows that predate the model, and it is
    // why both of those call sites keep working with no change at all.
    // A supplied-but-unknown eventId is a caller bug, not something to paper
    // over by minting a second event: the shift would end up orphaned from the
    // plan the caller meant to attach it to.
    const existing = eventId ? s.events.find((e) => e.id === eventId) : null;
    if (eventId && !existing) throw new Error("That event no longer exists.");
    const parent = existing ?? wrapEvent(s, { ...rest, createdAt });
    const o: Opportunity = {
      ...rest, id: id(s, "op"), createdAt,
      eventId: parent.id, seriesId: seriesId ?? null, bonusHours: bonusHours ?? 0,
    };
    s.opportunities.push(o);
    log(s, input.createdBy, "opportunity.create", "opportunity", o.id, `Created "${o.title}" (${o.capacity} spots)`);
    return o;
  },
  async updateOpportunity(oid, patch, actor) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    if (!o) throw new Error("opportunity not found");
    const before = { ...o };
    Object.assign(o, patch, { id: o.id, createdAt: o.createdAt });
    const changed = Object.keys(patch).filter((k) => (before as unknown as Record<string, unknown>)[k] !== (o as unknown as Record<string, unknown>)[k]);
    log(s, actor, "opportunity.update", "opportunity", o.id, `Edited "${o.title}": ${changed.join(", ") || "no-op"}`);
    return o;
  },
  async deleteOpportunity(oid, actor) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    if (!o) throw new NotFoundError(`opportunity ${oid} not found`);
    s.opportunities = s.opportunities.filter((x) => x.id !== oid);
    log(s, actor, "opportunity.delete", "opportunity", oid, `Deleted "${o.title}"`);
  },

  // -------------------------------------------------------------------------
  // Parent events, series, and recurrence
  // -------------------------------------------------------------------------

  async getEventsByIds(ids) {
    const s = store();
    // Same contract as the Supabase side: deduplicate, skip unknown ids rather
    // than returning holes, and make no promise about order. Callers build a
    // map from the result, so order never mattered — saying so keeps the two
    // backends honestly interchangeable instead of one accidentally depending
    // on insertion order the database would not reproduce.
    const wanted = new Set(ids.filter(Boolean));
    if (wanted.size === 0) return [];
    return s.events.filter((ev) => wanted.has(ev.id));
  },

  async listEventPlans(opts) {
    const s = store();
    const includeHidden = opts?.includeHidden ?? false;
    return s.events
      .map((ev) => planFor(s, ev, includeHidden))
      // An event whose every shift is hidden is itself hidden — otherwise the
      // student board would grow empty cards for drafts they can't open.
      .filter((plan) => includeHidden || plan.shifts.length > 0)
      .sort((a, b) => {
        const anchor = (p: EventPlan) => p.shifts[0]?.startsAt ?? p.event.createdAt;
        return anchor(a).localeCompare(anchor(b));
      });
  },
  async getEventPlan(eventId) {
    const s = store();
    const ev = s.events.find((e) => e.id === eventId);
    // No includeHidden here on purpose: this is the planner's read, and an
    // organizer looking at their own event must see their own drafts.
    return ev ? planFor(s, ev, true) : null;
  },
  async getEventPlanForOpportunity(opportunityId) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === opportunityId);
    if (!o) return null;
    const ev = s.events.find((e) => e.id === o.eventId);
    return ev ? planFor(s, ev, true) : null;
  },
  async getPublicOpportunityDetail(opportunityId) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === opportunityId);
    if (!o) return null;
    const siblings = s.opportunities
      .filter((shift) => shift.eventId === o.eventId && (shift.status === "open" || shift.status === "closed"))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((shift) => withCounts(s, shift));
    return {
      opportunity: withCounts(s, o),
      event: siblings.length > 1 ? s.events.find((event) => event.id === o.eventId) ?? null : null,
      siblings,
    };
  },

  async createEventPlan({ event, series, shifts, status, publishAt, imageUrl, actor }) {
    const s = store();
    const seqBefore = s.seq;
    const planSeqBefore = s.planSeq;
    const now = new Date().toISOString();
    try {
      // ---- BUILD. Nothing in this block touches the store. Every validation
      // failure (a bad schedule, an impossible template, a schedule longer
      // than a school year) throws from here, with the store untouched, so a
      // rejected plan cannot leave a half-published event behind.
      const ev: OpportunityEvent = { ...event, id: planId(s, "ev"), createdAt: now };
      const newSeries: OpportunitySeries[] = [];
      const newShifts: Opportunity[] = [];
      const common = {
        eventId: ev.id, status, publishAt: publishAt ?? null, imageUrl: imageUrl ?? null,
        color: ev.color, category: ev.category, createdBy: actor, createdAt: now,
      };
      if (series?.schedule) {
        const template = shiftTemplateSchema.parse(series.template);
        const schedule = opportunityScheduleSchema.parse(series.schedule);
        const sr: OpportunitySeries = {
          id: planId(s, "sr"), eventId: ev.id, template, schedule,
          createdBy: actor, createdAt: now,
        };
        newSeries.push(sr);
        // The shared expander, never local date math — see the module comment.
        for (const occ of expandSchedule(schedule, template)) {
          newShifts.push(buildShift(s, {
            ...common, seriesId: sr.id, template, startsAt: occ.startsAt, endsAt: occ.endsAt,
          }));
        }
      }
      // Explicit shifts are IN ADDITION to the expanded ones, and belong to no
      // series — they are one-offs the organizer added by hand.
      for (const shift of shifts ?? []) {
        const template = shiftTemplateSchema.parse(shift.template);
        newShifts.push(buildShift(s, {
          ...common, seriesId: null, template, startsAt: shift.startsAt, endsAt: shift.endsAt,
        }));
      }

      // ---- COMMIT. One synchronous splice per collection, no await, nothing
      // that can throw. Never append-as-you-go: a throw halfway through the
      // expansion above would otherwise leave real shifts hanging off an event
      // the caller believes was never created.
      s.events.push(ev);
      s.series.push(...newSeries);
      s.opportunities.push(...newShifts);
      log(s, actor, "event.create", "event", ev.id,
        `Created "${ev.name}" — ${newShifts.length} ${newShifts.length === 1 ? "shift" : "shifts"}`
        + `${newSeries.length ? ` from a repeating ${newSeries[0].schedule.kind} rule` : ""}`);
      return planFor(s, ev, true);
    } catch (err) {
      // The id counters are the only store state the build phase touched.
      s.seq = seqBefore;
      s.planSeq = planSeqBefore;
      throw err;
    }
  },

  async copyEvent({ eventId, firstDate, name, status, actor }) {
    const s = store();
    const source = s.events.find((e) => e.id === eventId);
    if (!source) throw new Error("event not found");
    const seqBefore = s.seq;
    const planSeqBefore = s.planSeq;
    const now = new Date().toISOString();
    const sourceShifts = s.opportunities
      .filter((o) => o.eventId === eventId)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const sourceSeries = s.series.filter((x) => x.eventId === eventId);
    try {
      // ---- BUILD (same discipline as createEventPlan).
      const target = schoolDateSchema.parse(firstDate);
      const anchor = sourceShifts.length
        ? schoolDateOf(sourceShifts[0].startsAt)
        : earliestScheduleDate(sourceSeries);
      if (!anchor) throw new Error("That event has no shifts or schedule to copy.");
      // ONE delta for every shift. A three-day event stays three days long
      // and Saturday's shift stays three days after Wednesday's, because each
      // shift moves by the same whole number of days rather than being
      // re-anchored individually.
      const delta = daysBetweenSchoolDates(anchor, target);
      const ev: OpportunityEvent = {
        ...source, id: planId(s, "ev"), name: name ?? `${source.name} (copy)`,
        createdBy: actor, createdAt: now,
      };
      // Draft unless told otherwise, so nobody publishes a duplicate by
      // accident. publishAt is dropped: a copy's publish time is never the
      // original's.
      const copyStatus: OpportunityStatus = status ?? "draft";
      const seriesIdMap = new Map<string, string>();
      const newSeries = sourceSeries.map((sr) => {
        // The copied rule is written as the explicit shifted DATES the source
        // series actually landed on, never as a shifted version of the rule
        // itself. Sliding a rule's start/end without touching its weekday or
        // day-of-month fields produces a rule that disagrees with the shifts
        // beside it: copying "every Tuesday, Oct 6-27" to start Thursday Oct
        // 15 moves every shift by 9 days onto Thursdays, while the slid rule
        // still says weekdays:[Tuesday] and re-expands to a different set of
        // dates entirely (three Tuesdays where four Thursday shifts exist).
        // A later "edit all occurrences" re-expands the rule, so that
        // disagreement would silently move a roster onto dates nobody signed
        // up for. Materialising the dates keeps rule and shifts identical by
        // construction, and matches the Supabase backend exactly.
        //
        // Shifting "the 2nd Tuesday of every month" by 9 days has no correct
        // rule-shaped answer anyway; shifting the dates it landed on does.
        const ownDates = sourceShifts
          .filter((o) => o.seriesId === sr.id)
          .map((o) => shiftDateBy(schoolDateOf(o.startsAt), delta));
        const copy: OpportunitySeries = {
          id: planId(s, "sr"), eventId: ev.id, template: { ...sr.template },
          // Fall back to the rule's own expansion only when the series somehow
          // owns no shifts, so a copy never stores an empty date list.
          schedule: {
            kind: "dates",
            dates: ownDates.length
              ? ownDates
              : expandScheduleDates(sr.schedule).map((d) => shiftDateBy(d, delta)),
          },
          createdBy: actor, createdAt: now,
        };
        seriesIdMap.set(sr.id, copy.id);
        return copy;
      });
      const newShifts = sourceShifts.map((o) => {
        // Wall clock is preserved (3pm stays 3pm) and elapsed length is
        // preserved, exactly as expandSchedule does it.
        const startsAt = schoolWallClockToInstant(
          shiftDateBy(schoolDateOf(o.startsAt), delta), schoolTimeOf(o.startsAt),
        );
        const elapsed = new Date(o.endsAt).getTime() - new Date(o.startsAt).getTime();
        return buildShift(s, {
          eventId: ev.id,
          seriesId: o.seriesId ? seriesIdMap.get(o.seriesId) ?? null : null,
          template: templateOf(o),
          startsAt: startsAt.toISOString(),
          endsAt: new Date(startsAt.getTime() + elapsed).toISOString(),
          status: copyStatus, publishAt: null, imageUrl: o.imageUrl ?? null,
          color: ev.color, category: ev.category, createdBy: actor, createdAt: now,
        });
      });

      // ---- COMMIT. Structure only. No signup, no attendance flag and no
      // hours entry is read here, let alone copied: a duplicated event starts
      // with an empty roster, always.
      s.events.push(ev);
      s.series.push(...newSeries);
      s.opportunities.push(...newShifts);
      log(s, actor, "event.copy", "event", ev.id,
        `Copied "${source.name}" to ${target} as "${ev.name}" — `
        + `${newShifts.length} shift(s) moved ${delta} day(s), no signups carried over (${copyStatus})`);
      return planFor(s, ev, true);
    } catch (err) {
      s.seq = seqBefore;
      s.planSeq = planSeqBefore;
      throw err;
    }
  },

  async updateSeries({ seriesId, opportunityId, scope, template, schedule, actor }) {
    const s = store();
    const sr = s.series.find((x) => x.id === seriesId);
    if (!sr) throw new Error("series not found");
    const pivot = s.opportunities.find((o) => o.id === opportunityId);
    if (!pivot) throw new Error("opportunity not found");
    if (pivot.eventId !== sr.eventId) throw new Error("That shift does not belong to this event.");
    const ev = s.events.find((e) => e.id === sr.eventId);
    if (!ev) throw new Error("event not found");
    const now = new Date().toISOString();

    // "occurrence" — the deliberate exception. Detaching FIRST is the whole
    // point: once seriesId is null, a later "change all occurrences" edit
    // walks past this shift instead of silently undoing the exception the
    // organizer just made.
    if (scope === "occurrence") {
      if (schedule) {
        throw new Error('A schedule change only means something at "future" or "series" scope.');
      }
      pivot.seriesId = null;
      if (template) applyTemplate(pivot, template);
      log(s, actor, "series.update", "series", sr.id,
        `"${ev.name}" — ${schoolDateOf(pivot.startsAt)} edited on its own and detached from the repeat`);
      return planFor(s, ev, true);
    }

    if (pivot.seriesId !== sr.id) throw new Error("That shift is no longer part of this series.");
    const members = s.opportunities
      .filter((o) => o.seriesId === sr.id)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const earlier = members.filter((o) => o.startsAt < pivot.startsAt);

    let target = sr;
    let scoped = members;
    let split = false;
    // "future" — split the series in two. The old rule keeps the occurrences
    // before the pivot and its OLD template; a new rule owns the pivot and
    // everything after it. "Future" with nothing earlier is just "series":
    // splitting there would leave behind a rule that generates nothing.
    if (scope === "future" && earlier.length > 0) {
      const future = members.filter((o) => o.startsAt >= pivot.startsAt);
      const next: OpportunitySeries = {
        id: planId(s, "sr"), eventId: sr.eventId, template: { ...sr.template },
        schedule: { kind: "dates", dates: future.map((o) => schoolDateOf(o.startsAt)) },
        createdBy: actor, createdAt: now,
      };
      s.series.push(next);
      for (const o of future) o.seriesId = next.id;
      // The old rule is narrowed to the dates it still owns, so re-expanding
      // it can never regenerate the dates that now belong to the split.
      sr.schedule = { kind: "dates", dates: earlier.map((o) => schoolDateOf(o.startsAt)) };
      target = next;
      scoped = future;
      split = true;
    }
    if (template) target.template = { ...target.template, ...template };

    const closed: Opportunity[] = [];
    let removed = 0;
    let added = 0;
    if (schedule) {
      target.schedule = opportunityScheduleSchema.parse(schedule);
      const pivotDate = schoolDateOf(pivot.startsAt);
      // At "future" scope the new rule only governs the pivot forward; dates
      // it produces before the pivot belong to the other half of the split.
      const occurrences = expandSchedule(target.schedule, target.template)
        .filter((occ) => scope === "series" || occ.date >= pivotDate);
      const wanted = new Set(occurrences.map((occ) => occ.date));

      for (const o of scoped) {
        if (wanted.has(schoolDateOf(o.startsAt))) continue;
        const hasRoster = s.signups.some((x) => x.opportunityId === o.id && x.state === "active");
        if (hasRoster) {
          // Cancel and report, never delete. Students are on this date; the
          // shift is closed to further signups and detached from the rule, but
          // the roster (and any hours already earned against it) survives and
          // it stays in the returned plan so the caller can see what happened.
          o.status = "closed";
          o.seriesId = null;
          closed.push(o);
        } else {
          s.opportunities = s.opportunities.filter((x) => x.id !== o.id);
          removed += 1;
        }
      }

      const covered = new Set(
        s.opportunities.filter((o) => o.seriesId === target.id).map((o) => schoolDateOf(o.startsAt)),
      );
      for (const occ of occurrences) {
        if (covered.has(occ.date)) continue;
        // New dates inherit the pivot's publication state rather than
        // appearing as drafts on a live event (or as live shifts on a draft).
        s.opportunities.push(buildShift(s, {
          eventId: ev.id, seriesId: target.id, template: target.template,
          startsAt: occ.startsAt, endsAt: occ.endsAt,
          status: pivot.status, publishAt: pivot.publishAt ?? null, imageUrl: pivot.imageUrl ?? null,
          color: ev.color, category: ev.category, createdBy: actor, createdAt: now,
        }));
        added += 1;
      }
    }

    if (template) {
      // Survivors and freshly-created dates alike; the detached ones above are
      // excluded by construction, which is what "detached" is for.
      for (const o of s.opportunities.filter((x) => x.seriesId === target.id)) {
        applyTemplate(o, template);
      }
    }

    const notes = [
      split ? "series split at this occurrence" : null,
      template ? "template updated" : null,
      schedule ? `schedule updated (+${added} new, -${removed} empty date(s))` : null,
      closed.length
        ? `kept and closed rather than deleted (students signed up): ${closed.map((o) => schoolDateOf(o.startsAt)).join(", ")}`
        : null,
    ].filter(Boolean);
    log(s, actor, "series.update", "series", target.id,
      `"${ev.name}" — ${scope} scope: ${notes.join("; ") || "no-op"}`);
    return planFor(s, ev, true);
  },

  async updateEvent(eventId, patch, actor) {
    const s = store();
    const ev = s.events.find((e) => e.id === eventId);
    if (!ev) throw new Error("event not found");
    const before = { ...ev };
    Object.assign(ev, patch, { id: ev.id, createdAt: ev.createdAt, createdBy: ev.createdBy });
    const changed = Object.keys(patch).filter(
      (k) => (before as unknown as Record<string, unknown>)[k] !== (ev as unknown as Record<string, unknown>)[k],
    );
    log(s, actor, "event.update", "event", ev.id, `Edited "${ev.name}": ${changed.join(", ") || "no-op"}`);
    return ev;
  },
  async deleteEvent(eventId, actor) {
    const s = store();
    const ev = s.events.find((e) => e.id === eventId);
    if (!ev) return;
    // Exactly migration 0013's foreign keys: opportunities cascade from the
    // event, signups cascade from the opportunities, and hours_entries are
    // `on delete set null` — credit a student already earned is never deleted
    // along with the event, it just loses its link (opportunityTitle keeps the
    // entry readable on /me).
    const shiftIds = new Set(s.opportunities.filter((o) => o.eventId === eventId).map((o) => o.id));
    const signupCount = s.signups.filter((x) => shiftIds.has(x.opportunityId)).length;
    s.opportunities = s.opportunities.filter((o) => o.eventId !== eventId);
    s.series = s.series.filter((x) => x.eventId !== eventId);
    s.signups = s.signups.filter((x) => !shiftIds.has(x.opportunityId));
    for (const h of s.hours) {
      if (h.opportunityId && shiftIds.has(h.opportunityId)) h.opportunityId = null;
    }
    s.events = s.events.filter((e) => e.id !== eventId);
    log(s, actor, "event.delete", "event", eventId,
      `Deleted "${ev.name}" — ${shiftIds.size} shift(s) and ${signupCount} signup(s) removed with it`);
  },
  async listSeries(eventId) {
    return store().series
      .filter((x) => x.eventId === eventId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },

  async signUp({ opportunityId, studentEmail, studentName, wantsReminder }) {
    const s = store();
    // Everything from here to the final `return` is deliberately synchronous:
    // no `await` may be introduced inside this block. Node runs one turn of
    // the event loop at a time, so a straight-line read-check-write can't be
    // interleaved by a second request — but a single stray `await` would open
    // exactly that window and let two racers past the duplicate check.
    const opp = s.opportunities.find((o) => o.id === opportunityId);
    // The Supabase backend gets this for free from the signups foreign key;
    // the mock used to happily accept a signup for an id that never existed
    // and silently file it as waitlist #1 against a capacity of zero.
    if (!opp) throw new DataRejection(404, "That opportunity no longer exists.");
    // Signup eligibility is enforced HERE, not in the UI: SignupButton only
    // hides the control for `closed`, and the board's Archive still links past
    // events straight to /o/[id], so a past-but-still-`open` shift rendered a
    // live Sign Up button — free hours credit. Both checks are synchronous on
    // purpose; adding an `await` here would reopen the double-signup race the
    // comment above guards against.
    if (opp.status !== "open") {
      throw new DataRejection(
        409,
        opp.status === "closed"
          ? "Signups are closed for this event."
          : "That event isn't open for signups yet.",
      );
    }
    if (new Date(opp.endsAt).getTime() <= Date.now()) {
      throw new DataRejection(409, "That event has already ended.");
    }

    const existing = s.signups.find(
      (x) => x.opportunityId === opportunityId && x.studentEmail === studentEmail && x.state === "active",
    );
    if (existing) return resolve(s, opportunityId).find((x) => x.id === existing.id)!;
    const su: Signup = {
      id: id(s, "su"), opportunityId, studentEmail, studentName,
      state: "active", attended: null, wantsReminder: !!wantsReminder,
      createdAt: new Date().toISOString(),
    };
    s.signups.push(su);
    const r = resolve(s, opportunityId).find((x) => x.id === su.id)!;
    log(s, studentEmail, "signup.create", "signup", su.id,
      `${studentName} signed up (${r.slot}${r.slot === "waitlist" ? ` #${r.position}` : ""})`);
    return r;
  },
  async cancelSignup({ signupId, actor, asAdmin, reason, studentMessage }) {
    const s = store();
    const su = s.signups.find((x) => x.id === signupId);
    if (!su) throw new NotFoundError(`signup ${signupId} not found`);
    if (su.state !== "active") return; // already cancelled/removed — idempotent no-op
    // Ownership lives at the data layer, not in the action: signup ids are
    // sequential base36, so an id arriving from the browser is an enumerable
    // guess. Without this a student could cancel anyone's signup — and the
    // audit row below would file it under the *attacker's* email, so the log
    // read like a legitimate self-cancel. `asAdmin` callers are already gated
    // on a staff session by src/app/admin/signups/actions.ts.
    if (!asAdmin && su.studentEmail.trim().toLowerCase() !== actor.trim().toLowerCase()) {
      throw new Error("That signup isn't yours to cancel.");
    }
    su.state = asAdmin ? "removed_admin" : "cancelled_self";
    su.stateChangedBy = actor;
    su.stateReason = reason ?? null;
    if (asAdmin && studentMessage?.trim()) {
      s.studentMessages.unshift({
        id: id(s, "sm"), studentEmail: su.studentEmail, body: studentMessage.trim(), author: actor,
        createdAt: new Date().toISOString(), signupId: su.id,
      });
    }
    log(s, actor, asAdmin ? "signup.remove" : "signup.cancel", "signup", su.id,
      `${asAdmin ? "Removed" : "Cancelled"} ${su.studentName}${reason ? ` — ${reason}` : ""}`);
  },
  async listSignups(opportunityId) {
    return resolve(store(), opportunityId);
  },
  async listSignupsForStudent(studentEmail) {
    const s = store();
    const mine = s.signups.filter((x) => x.studentEmail === studentEmail && x.state === "active");
    return mine.map((x) => ({
      ...resolve(s, x.opportunityId).find((r) => r.id === x.id)!,
      opportunity: s.opportunities.find((o) => o.id === x.opportunityId)!,
    }));
  },
  async getSignup(signupId) {
    const s = store();
    return s.signups.find((x) => x.id === signupId) ?? null;
  },
  async setAttendance({ signupId, attended, actor }) {
    const s = store();
    const su = s.signups.find((x) => x.id === signupId);
    if (!su) throw new NotFoundError(`signup ${signupId} not found`);
    // A waitlisted student never worked the shift, so awarding hours is always
    // a mistake. signups-view.tsx already disables the checkbox, but the action
    // is callable directly — the guard has to be here too. Un-ticking stays
    // allowed at any slot so a past mis-award can still be undone.
    if (attended && resolve(s, su.opportunityId).find((x) => x.id === signupId)?.slot === "waitlist") {
      throw new Error("That student is on the waitlist — move them into a confirmed spot before marking attendance.");
    }
    su.attended = attended;
    const opp = s.opportunities.find((o) => o.id === su.opportunityId);
    // bonusHours is ADDITIVE, never a replacement rate: the gold-star pitch on
    // the card is on top of the base credit, and the audit line below records
    // both halves so a later "why did she get 5 hours for a 2-hour shift?"
    // has an answer that doesn't require reading the opportunity row.
    const base = opp?.hoursValue ?? 0;
    const bonus = opp?.bonusHours ?? 0;
    const total = base + bonus;
    // THE IDEMPOTENCE GUARD (pre-existing, deliberately kept as-is and now
    // load-bearing for bonus hours too). One hours entry per signup id, so:
    // confirm twice and the second confirm finds `existing` and writes
    // nothing; confirm -> un-confirm -> confirm removes the entry and writes
    // exactly one new one. Either way the student is credited once. Do not
    // "simplify" this into an unconditional push, and do not add an `await`
    // between the find and the push — the whole block is synchronous for the
    // same reason signUp's is.
    const existing = s.hours.find((h) => h.signupId === signupId);
    if (attended && !existing && opp) {
      s.hours.push({
        id: id(s, "hr"), studentEmail: su.studentEmail, studentName: su.studentName,
        signupId, opportunityId: opp.id, opportunityTitle: opp.title,
        hours: total, source: "attendance", createdBy: actor,
        // The note carries the split onto /me as well, but only when there is
        // a bonus to explain — a plain shift stays visually plain.
        note: bonus > 0 ? `${base}h base + ${bonus}h bonus` : null,
        createdAt: new Date().toISOString(),
      });
    } else if (!attended && existing) {
      s.hours = s.hours.filter((h) => h.signupId !== signupId);
    }
    log(s, actor, "signup.attendance", "signup", signupId,
      `${su.studentName}: ${attended
        ? `attended (+${total}h — ${base}h base + ${bonus}h bonus)`
        : "marked not attended"}`);
  },

  async listStudents(): Promise<StudentSummary[]> {
    const s = store();
    // A freshly registered student with no signups or hours yet still has a
    // profile — without this they'd be invisible to Mr. Pham until their
    // first shift, even though registration just collected their student ID
    // and officer seat.
    const known = new Map<string, string>();
    // Lowest priority: name snapshots frozen on old signup/hours rows at the
    // time they were written — they can go stale, and a historical-import
    // hours row has even been seen holding an email address in student_name.
    for (const su of s.signups) known.set(su.studentEmail, su.studentName);
    for (const h of s.hours) known.set(h.studentEmail, h.studentName);
    // The roster directory is the authoritative person record over those
    // snapshots — matches supabase.ts's listStudents, where the `students`
    // table (kept current by every touchStudent call, roster import
    // included) is applied last for the same reason.
    for (const [email, name] of s.importedPeople) {
      known.set(email, name?.trim() || known.get(email) || email);
    }
    // Highest priority: a live registered account's own name is the
    // freshest source of truth and wins even over the roster import.
    for (const email of s.studentProfiles.keys()) {
      const accountName = s.accounts.get(email)?.name;
      known.set(email, accountName?.trim() || known.get(email) || email);
    }
    return [...known.entries()]
      .map(([email, name]) => {
        const profile = s.studentProfiles.get(email);
        return {
          email, name,
          // Only rows already earned rank a student — a future-dated import
          // row (a scheduled shift, not a worked one) can't move the board.
          totalHours: earnedEntries(s.hours.filter((h) => h.studentEmail === email), Date.now())
            .reduce((t, h) => t + h.hours, 0),
          gradeLevel: profile?.gradeLevel ?? null,
          studentId: profile?.studentId ?? null,
          asbPeriod: profile?.asbPeriod ?? null,
          officerScope: profile?.officerScope ?? "none",
          officerRole: profile?.officerRole ?? null,
          accountStatus: (s.accounts.get(email)?.status ?? "none") as StudentSummary["accountStatus"],
        };
      })
      .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name));
  },
  async getStudentProfile(email) {
    return store().studentProfiles.get(email.trim().toLowerCase()) ?? null;
  },
  async setStudentProfile({ email, name, gradeLevel, studentId, asbPeriod, officerScope, officerRole, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const profile: StudentProfile = {
      email: normalized, gradeLevel, studentId, asbPeriod, officerScope,
      officerRole: officerScope === "none" ? null : officerRole,
    };
    s.studentProfiles.set(normalized, profile);
    const officerNote = profile.officerScope === "none" ? "" : ` · ${profile.officerScope === "class" ? "class" : "exec board"} ${profile.officerRole}`;
    log(s, actor, "student.profile", "student", normalized,
      `${name}: grade ${gradeLevel ?? "—"}, ID ${studentId ?? "—"}, ${asbPeriod ?? "no period on file"}${officerNote}`);
  },
  async setStudentGrade({ email, name, gradeLevel, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const existing = s.studentProfiles.get(normalized);
    s.studentProfiles.set(normalized, {
      email: normalized, gradeLevel,
      studentId: existing?.studentId ?? null, asbPeriod: existing?.asbPeriod ?? null,
      officerScope: existing?.officerScope ?? "none", officerRole: existing?.officerRole ?? null,
    });
    log(s, actor, "student.grade", "student", normalized,
      `${name}: ${gradeLevel ? `grade ${gradeLevel}` : "grade cleared"}`);
  },
  async getHours(studentEmail) {
    const s = store();
    // "Hours earned" (the label this feeds on /me and /admin/hours) excludes
    // anything dated after today — a scheduled-but-not-worked shift isn't a
    // hole in the history, it just hasn't happened.
    const entries = earnedEntries(
      s.hours.filter((h) => h.studentEmail === studentEmail),
      Date.now(),
    ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { entries, total: entries.reduce((t, h) => t + h.hours, 0) };
  },
  async getHoursForEmails(emails) {
    const s = store();
    const now = Date.now();
    const result = new Map<string, { entries: HoursEntry[]; total: number }>();
    for (const email of emails) {
      const entries = earnedEntries(
        s.hours.filter((h) => h.studentEmail === email),
        now,
      ).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      result.set(email, { entries, total: entries.reduce((t, h) => t + h.hours, 0) });
    }
    return result;
  },
  async getHoursReport({ start, end }) {
    const s = store();
    const inWindow = s.hours.filter((h) => h.createdAt >= start && h.createdAt <= end);
    const byStudent = new Map<string, { email: string; name: string; entries: HoursEntry[]; total: number }>();
    for (const h of inWindow) {
      const bucket = byStudent.get(h.studentEmail) ?? { email: h.studentEmail, name: h.studentName, entries: [], total: 0 };
      bucket.entries.push(h);
      bucket.total += h.hours;
      byStudent.set(h.studentEmail, bucket);
    }
    const students = [...byStudent.values()]
      .map((b) => ({ ...b, entries: b.entries.sort((a, c) => c.createdAt.localeCompare(a.createdAt)) }))
      .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    return { students, windowTotal: students.reduce((t, st) => t + st.total, 0) };
  },
  async adjustHours({ studentEmail, studentName, hours, note, actor, source }) {
    // A sane bound, independent of whatever the caller already checked
    // (actions.ts/admin-hours only reject zero/NaN): Supabase's hours_entries
    // .hours column is numeric(6,2), capped at 9999.99, and a typo like 50000
    // (meant to be 5.0) would pass mock's old zero/NaN-only check, get
    // written locally, then fail on Supabase with an opaque numeric overflow
    // error — same input, two different outcomes. 999 is comfortably under
    // that ceiling and far past any real volunteer-hours correction. Mirrored
    // in supabase.ts's adjustHours and enforced again in Postgres itself via
    // the CHECK constraint in migration 0015.
    if (Math.abs(hours) > 999) {
      throw new Error("Hours adjustment must be between -999 and 999.");
    }
    const s = store();
    const h: HoursEntry = {
      id: id(s, "hr"), studentEmail, studentName, hours,
      note: note ?? null, source: source ?? "admin_manual", createdBy: actor,
      createdAt: new Date().toISOString(),
    };
    s.hours.push(h);
    log(s, actor, "hours.adjust", "hours", h.id,
      `${hours >= 0 ? "+" : ""}${hours}h for ${studentName}${note ? ` — ${note}` : ""}`);
    return h;
  },
  async leaderboard(): Promise<Leaderboard> {
    return buildLeaderboard(await mockDb.listStudents());
  },

  async createHoursRequest({ studentEmail, studentName, hours, justification, voucherNote }) {
    const s = store();
    const req: HoursRequest = {
      id: id(s, "hq"), studentEmail, studentName, hours, justification,
      voucherNote: voucherNote ?? null, status: "pending",
      createdAt: new Date().toISOString(), resolvedAt: null, resolvedBy: null,
    };
    s.hoursRequests.push(req);
    log(s, studentEmail, "hours_request.create", "hours_request", req.id,
      `${studentName} requested ${hours}h — ${justification}`);
    return req;
  },
  async listHoursRequests(opts) {
    const s = store();
    return s.hoursRequests
      .filter((r) => !opts?.status || r.status === opts.status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async resolveHoursRequest({ requestId, decision, actor }) {
    const s = store();
    // Synchronous claim, matching signUp's discipline: read-check-write with
    // no `await` in between, so a double-resolve (two admins racing the same
    // triage card) can't both pass the pending check and double-grant hours.
    const req = s.hoursRequests.find((r) => r.id === requestId);
    if (!req) throw new Error("Hours request not found.");
    if (req.status !== "pending") return { awardedHoursEntryId: null }; // already resolved — no-op
    req.status = decision;
    req.resolvedAt = new Date().toISOString();
    req.resolvedBy = actor;
    let awardedHoursEntryId: string | null = null;
    if (decision === "approved") {
      const entry = await mockDb.adjustHours({
        studentEmail: req.studentEmail, studentName: req.studentName,
        hours: req.hours, note: req.justification, actor,
      });
      awardedHoursEntryId = entry.id;
    }
    log(s, actor, decision === "approved" ? "hours_request.approve" : "hours_request.deny",
      "hours_request", req.id,
      `${decision === "approved" ? "Approved" : "Denied"} ${req.hours}h request from ${req.studentName}${req.voucherNote ? ` (voucher: ${req.voucherNote})` : ""}`);
    return { awardedHoursEntryId };
  },

  async submitClubForm(input) {
    const s = store();
    // Same discipline as signUp above: check-then-write with no `await`
    // between them. actions.ts already does a read-then-write duplicate
    // check of its own (for the friendly "did you mean to update?" prompt),
    // but that check and this write happen in two separate calls with an
    // awaited round-trip in between — exactly the window where two
    // concurrent submissions of the same new club could both pass. This
    // synchronous re-check right before the write is the real guard.
    const dupe = s.clubs.some(
      (c) =>
        c.schoolYear === input.schoolYear &&
        c.clubName.trim().toLowerCase() === input.clubName.trim().toLowerCase(),
    );
    if (dupe) {
      throw new Error(`"${input.clubName}" has already been filed for ${input.schoolYear}.`);
    }
    const c: ClubSubmission = {
      ...input, id: id(s, "cl"), createdAt: new Date().toISOString(),
      reviewStatus: "pending", reviewedBy: null, reviewedAt: null,
    };
    s.clubs.push(c);
    log(s, input.submittedBy, "club.submit", "club", c.id, `Club form filed: ${c.clubName}`);
    return c;
  },
  async listClubForms() {
    const s = store();
    return [...s.clubs].sort((a, b) => a.clubName.localeCompare(b.clubName));
  },
  async listClubsPublic(): Promise<SafeClub[]> {
    const s = store();
    // Explicit allowlist, field by field — never spread ClubSubmission, so a
    // future field added there (another presidentSomething, say) doesn't
    // leak onto the public page by default.
    //
    // P0: an unmoderated ("pending") or deferred submission must never reach
    // the public page — only what Mr. Pham has actually approved.
    return [...s.clubs]
      .filter((c) => c.reviewStatus === "approved")
      .sort((a, b) => a.clubName.localeCompare(b.clubName))
      .map((c) => ({
        id: c.id,
        clubName: c.clubName,
        category: c.category,
        advisor1: c.advisor1,
        advisor2: c.advisor2 ?? null,
        presidentName: c.presidentName,
        socialHandle: c.socialHandle ?? null,
        meetingSchedule: c.meetingSchedule,
        meetingLocation: c.meetingLocation,
        schoolYear: c.schoolYear,
      }));
  },

  async listAnnouncements(opts) {
    const s = store();
    const today = pacificToday();
    return s.announcements
      .filter((a) => (opts?.activeOnly ? !a.activeUntil || a.activeUntil >= today : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async createAnnouncement({ body, activeUntil, createdBy, kind }) {
    const s = store();
    const a: Announcement = {
      id: id(s, "an"), body: body.trim(), activeUntil: activeUntil ?? null,
      createdBy, createdAt: new Date().toISOString(), kind: kind ?? "info",
    };
    s.announcements.push(a);
    log(s, createdBy, "announcement.create", "announcement", a.id, `Posted: ${a.body}`);
    return a;
  },
  async deleteAnnouncement(annId, actor) {
    const s = store();
    const a = s.announcements.find((x) => x.id === annId);
    if (!a) throw new NotFoundError(`announcement ${annId} not found`);
    s.announcements = s.announcements.filter((x) => x.id !== annId);
    log(s, actor, "announcement.delete", "announcement", annId, `Removed: ${a.body}`);
  },
  async listStudentMessages(studentEmail) {
    const normalized = studentEmail.trim().toLowerCase();
    return store().studentMessages
      .filter((message) => message.studentEmail === normalized)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async sendStudentMessage({ studentEmail, body, author, signupId }) {
    const s = store();
    const message: StudentMessage = {
      id: id(s, "sm"), studentEmail: studentEmail.trim().toLowerCase(), body: body.trim(), author,
      createdAt: new Date().toISOString(), signupId: signupId ?? null,
    };
    s.studentMessages.unshift(message);
    log(s, author, "student.message", "student", message.studentEmail, `Sent note to ${message.studentEmail}`);
    return message;
  },

  async listTriageCards(): Promise<TriageCard[]> {
    const s = store();
    const signupsByOpportunity = new Map(
      s.opportunities.map((o) => [o.id, resolve(s, o.id)] as const),
    );
    const { classStandings } = await mockDb.leaderboard();
    const cards = buildTriageCards({
      now: Date.now(),
      opportunities: s.opportunities,
      signupsByOpportunity,
      clubs: s.clubs,
      decidedCardIds: new Set(s.triageDecisions.keys()),
      standings: classStandings,
    });
    // Hours requests aren't part of derive.ts's buildTriageCards (that stays
    // opportunity/club shaped) — built here and prepended, since like
    // attendance they directly award hours and should be cleared first.
    const pendingRequests = s.hoursRequests
      .filter((r) => r.status === "pending")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const requestCards: TriageCard[] = pendingRequests.map((r) => ({
      id: `hoursreq:${r.id}`,
      kind: "hours_request",
      question: `${r.studentName} requests +${r.hours}h — ${r.justification}`,
      context: r.voucherNote ? `Voucher: ${r.voucherNote}` : "No voucher note provided.",
      meta: `+${r.hours}h`,
      yesLabel: "Approve",
      noLabel: "Deny",
    }));
    const now = Date.now();
    return [...requestCards, ...cards].filter((c) => {
      const until = s.triageSnoozedUntil.get(c.id);
      return !until || new Date(until).getTime() <= now;
    });
  },

  async resolveTriageCard({ cardId, decision, actor, sessionId }) {
    const s = store();
    // A caller that never opens a "deck" (Gatsby's own actions, tests) gets a
    // singleton session — undo-the-deck on a lone decision just undoes that
    // one decision, which is the correct behavior for a session of one.
    const session = sessionId ?? id(s, "sess");

    // Generic across every card kind — snoozes the card without touching
    // whatever it's asking about, so it just resurfaces later re-derived
    // from live state (same deterministic id) instead of being decided.
    if (decision === "remind_later") {
      const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      s.triageSnoozedUntil.set(cardId, until);
      log(s, actor, "triage.snooze", "triage_card", cardId, `Snoozed until ${until}`);
      const historyId = recordTriageHistory(
        s, session, cardId, decision, "Reminding you tomorrow", actor, { kind: "snooze", cardId },
      );
      return { ok: true, message: "Reminding you tomorrow", historyId };
    }
    // A fresh decision on a card that was previously snoozed should clear
    // the snooze — otherwise a stale entry lingers in the map forever
    // (harmless, since listTriageCards only reads it for still-live ids, but
    // needless growth for a card that's now actually resolved).
    s.triageSnoozedUntil.delete(cardId);
    const yes = decision === "yes";

    if (cardId.startsWith("hoursreq:")) {
      const requestId = cardId.slice("hoursreq:".length);
      const req = s.hoursRequests.find((r) => r.id === requestId);
      if (!req || req.status !== "pending") return { ok: false, message: "That request is gone." };
      const { awardedHoursEntryId } = await mockDb.resolveHoursRequest({
        requestId, decision: yes ? "approved" : "denied", actor,
      });
      const message = yes
        ? `+${req.hours}h approved for ${req.studentName}` : `Denied request from ${req.studentName}`;
      const historyId = recordTriageHistory(
        s, session, cardId, decision, message, actor, { kind: "hours_request", requestId, awardedHoursEntryId },
      );
      return { ok: true, message, historyId };
    }

    if (cardId.startsWith("att:")) {
      const signupId = cardId.slice(4);
      const su = s.signups.find((x) => x.id === signupId);
      if (!su) return { ok: false, message: "That signup is gone." };
      await mockDb.setAttendance({ signupId, attended: yes, actor });
      const message = `${su.studentName} ${yes ? "marked present" : "marked absent"}`;
      const historyId = recordTriageHistory(s, session, cardId, decision, message, actor, { kind: "attendance", signupId });
      return { ok: true, message, historyId };
    }

    if (cardId.startsWith("staff:")) {
      const oppId = cardId.slice(6);
      const o = s.opportunities.find((x) => x.id === oppId);
      if (!o) return { ok: false, message: "That event is gone." };
      s.triageDecisions.set(cardId, decision);
      log(s, actor, yes ? "triage.delegate" : "triage.dismiss", "opportunity", oppId,
        yes ? `Delegated "${o.title}" for staffing` : `Left "${o.title}" unstaffed`);
      const message = yes ? `${o.title} delegated` : `${o.title} left as is`;
      const historyId = recordTriageHistory(s, session, cardId, decision, message, actor, { kind: "staffing", cardId });
      return { ok: true, message, historyId };
    }

    if (cardId === "clubs:pending") {
      const pending = s.clubs.filter((c) => c.reviewStatus === "pending");
      if (pending.length === 0) return { ok: false, message: "Nothing pending." };
      const at = new Date().toISOString();
      const clubIds = pending.map((c) => c.id);
      for (const c of pending) {
        c.reviewStatus = yes ? "approved" : "deferred";
        c.reviewedBy = actor;
        c.reviewedAt = at;
      }
      log(s, actor, yes ? "club.approve" : "club.defer", "club", "batch",
        `${pending.length} club ${pending.length === 1 ? "file" : "files"} ${yes ? "approved" : "deferred"}`);
      const message = `${pending.length} ${yes ? "approved" : "deferred"}`;
      const historyId = recordTriageHistory(s, session, cardId, decision, message, actor, { kind: "clubs_batch", clubIds });
      return { ok: true, message, historyId };
    }

    return { ok: false, message: "Unknown card." };
  },

  async listTriageHistory() {
    const s = store();
    const today = schoolDateOf(new Date());
    return s.triageHistory
      .filter((e) => schoolDateOf(e.at) === today)
      // Newest first, but a rewound-then-redone clock (rare, mock only) can't
      // invert this — insertion order (unshift) is the tiebreak, not `at`.
      .map((e): TriageHistoryEntry => ({
        id: e.id, sessionId: e.sessionId, cardId: e.cardId, kind: e.kind, decision: e.decision,
        summary: e.summary, actor: e.actor, at: e.at, revertedAt: e.revertedAt, revertedBy: e.revertedBy,
      }));
  },

  async undoTriageDecision({ historyId, actor }) {
    const s = store();
    const entry = s.triageHistory.find((e) => e.id === historyId);
    if (!entry) return { ok: false, message: "That decision is gone." };
    return revertOneTriageEntry(s, entry, actor);
  },

  async undoTriageFrom({ historyId, actor }) {
    const s = store();
    const anchor = s.triageHistory.find((e) => e.id === historyId);
    if (!anchor) return { ok: false, message: "That decision is gone.", revertedCount: 0 };
    // triageHistory is newest-first, so "this entry and everything after it
    // in time" is everything from the anchor's index to the end of the array.
    const anchorIndex = s.triageHistory.indexOf(anchor);
    const targets = s.triageHistory.slice(anchorIndex).filter((e) => !e.revertedAt);
    let revertedCount = 0;
    const skipped: string[] = [];
    for (const entry of targets) {
      const result = await revertOneTriageEntry(s, entry, actor);
      if (result.ok) revertedCount += 1;
      else skipped.push(entry.summary);
    }
    if (revertedCount === 0) {
      return { ok: false, message: skipped.length ? `Couldn't undo any of it — ${skipped[0]}` : "Nothing to undo.", revertedCount };
    }
    const message = skipped.length
      ? `Undid ${revertedCount}, skipped ${skipped.length} that changed since (${skipped[0]})`
      : `Undid ${revertedCount} decision${revertedCount === 1 ? "" : "s"}`;
    return { ok: true, message, revertedCount };
  },

  async listAudit(limit = 100) {
    return store().audit.slice(0, limit);
  },

  async listTasks() {
    return [...store().tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async createTask(input) {
    const s = store();
    const task: AsbTask = { ...input, id: id(s, "task"), createdAt: new Date().toISOString() };
    s.tasks.unshift(task);
    log(s, input.createdBy, "task.create", "task", task.id, `Assigned "${task.title}"${task.assignee ? ` to ${task.assignee}` : ""}`);
    return task;
  },
  async updateTaskStage(taskId, stage, actor) {
    const s = store();
    const task = s.tasks.find((item) => item.id === taskId);
    if (!task) throw new NotFoundError(`task ${taskId} not found`);
    task.stage = stage;
    log(s, actor, "task.stage", "task", task.id, `Moved "${task.title}" to ${stage.replace("_", " ")}`);
    return task;
  },
  async listMessages(channel) {
    return store().messages.filter((message) => !channel || message.channel === channel)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async sendMessage(input) {
    const s = store();
    const message: AsbMessage = { ...input, id: id(s, "msg"), createdAt: new Date().toISOString() };
    s.messages.push(message);
    log(s, input.author, "message.send", "message", message.id, `Message sent to ${message.channel}`);
    return message;
  },
  async listPaperwork() {
    return [...store().paperwork].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async createPaperwork(input) {
    const s = store();
    const item: PaperworkItem = { ...input, id: id(s, "paper"), createdAt: new Date().toISOString() };
    s.paperwork.unshift(item);
    log(s, input.createdBy, "paperwork.create", "paperwork", item.id, `Filed ${item.type}: "${item.title}"`);
    return item;
  },
  async updatePaperworkState(itemId, state, actor) {
    const s = store();
    const item = s.paperwork.find((entry) => entry.id === itemId);
    if (!item) throw new NotFoundError(`paperwork item ${itemId} not found`);
    item.state = state;
    log(s, actor, "paperwork.state", "paperwork", item.id, `Moved "${item.title}" to ${state.replaceAll("_", " ")}`);
    return item;
  },

  // -------------------------------------------------------------------------
  // Real roster import (src/lib/data/seed/roster.ts) — manually triggered
  // from /admin/import, never automatic. Every step is keyed by email (or a
  // deterministic historical-hours id), so running this twice never
  // duplicates a person or an hours entry.
  // -------------------------------------------------------------------------
  async importRoster(actor) {
    const s = store();
    let studentsImported = 0, studentsSkipped = 0;
    let staffImported = 0, staffSkipped = 0;
    let hoursImported = 0, hoursSkipped = 0;

    for (const [rawEmail, name] of SEED_STUDENTS) {
      const email = rawEmail.trim().toLowerCase();
      const isNew = !s.importedPeople.has(email);
      if (isNew) studentsImported++; else studentsSkipped++;
      s.importedPeople.set(email, name);
      // Real registration data (grade, student ID, ...) always wins — only
      // fill in a bare profile (so the student shows up at all pre-signup)
      // when nothing is on file yet. Never stomp a real registration with
      // the nulls this import inherently has.
      if (!s.studentProfiles.has(email)) {
        s.studentProfiles.set(email, {
          email, gradeLevel: null, studentId: null, asbPeriod: null,
          officerScope: "none", officerRole: null,
        });
      }
    }

    for (const [rawEmail, name] of SEED_STAFF) {
      const email = rawEmail.trim().toLowerCase();
      const isNew = !s.importedPeople.has(email);
      if (isNew) staffImported++; else staffSkipped++;
      s.importedPeople.set(email, name);
    }

    SEED_HOURS.forEach(([rawEmail, name, hours, activityTitle, isoDate], index) => {
      const email = rawEmail.trim().toLowerCase();
      // Deterministic id (not the seq-based `id()` counter) so a second
      // import run can recognize — and skip — a row it already created.
      const historicalId = `hr_hist_${index.toString(36).padStart(4, "0")}`;
      if (s.hours.some((h) => h.id === historicalId)) {
        hoursSkipped++;
        return;
      }
      s.hours.push({
        id: historicalId, studentEmail: email, studentName: name,
        opportunityTitle: activityTitle, hours, source: "admin_manual",
        note: null, createdBy: actor, createdAt: new Date(isoDate).toISOString(),
        historical: true,
      });
      hoursImported++;
    });

    log(s, actor, "roster.import", "roster", "district-export-2026-08",
      `Imported ${studentsImported} students, ${staffImported} staff, ${hoursImported} historical hours entries ` +
      `(skipped ${studentsSkipped + staffSkipped} already-known people, ${hoursSkipped} already-imported hours rows)`);

    return { studentsImported, studentsSkipped, staffImported, staffSkipped, hoursImported, hoursSkipped };
  },
};
