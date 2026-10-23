// In-memory store: one singleton on globalThis.__asbStore, reseeded on cold start.

import type { Account, Announcement, AuditEvent, ClubSubmission, GradeLevel, HoursEntry, HoursRequest, Opportunity, OpportunityEvent, OpportunitySeries, Notification, Signup, StudentMessage, StudentProfile } from "../../types";
import { DEFAULT_SHIFT_LOCATION } from "../../types";
import { slotSignups, type HoursBatch } from "../core";
import type { TriageHistoryRow } from "./helpers";
import type { RosterRecord } from "../core/roster";
import type { LtaPlan } from "../core/lta-plan";
import type { Crew } from "../api/crews";
import { SEED_CLUBS } from "../seed/clubs";
import { buildSchoolDaySeed, SEED_SETTINGS } from "../core/school-calendar-seed";
import type { SchoolDay } from "../api/calendar";
import { hoursAgo, seedSchoolShift } from "../seed/dates";
import { paletteHex } from "../../../components/admin/opportunity-colors";
import { randomBytes, scryptSync } from "crypto";
import { REQUIRED_ADMIN_EMAILS } from "../../students";

// Sync scrypt, matching password.ts's format exactly — used only to seed the
// two dev admin accounts at module load, where an async hash would require
// making store() itself async across every caller.
function seedPasswordHash(password: string): string {
  const N = 16384, r = 8, p = 1;
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, 64, { N, r, p, maxmem: 128 * N * r * 2 });
  return `scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export interface ResetCodeRow {
  email: string; codeHash: string; issuedBy: string; issuedAt: number; expiresAt: number;
  attempts: number; usedAt?: number; revokedAt?: number;
}

export interface CalendarTokenRow { email: string; tokenHash: string; createdAt: number; revokedAt?: number }

export interface Store {
  accounts: Map<string, Account>;
  /** Reset codes (migration 0037). Mirrors public.reset_codes. */
  resetCodes: ResetCodeRow[];
  /** Calendar feed tokens (migration 0047). Mirrors public.calendar_tokens. */
  calendarTokens: CalendarTokenRow[];
  /** The plan the ASB advisor thinks of ("Homecoming setup"). Mirrors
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
  /** Mirrors public.crews / crew_members / crew_practices (0050). */
  crews: Crew[];
  crewMembers: { crewId: string; email: string }[];
  crewPractices: { crewId: string; seriesId: string }[];
  opportunities: Opportunity[];
  signups: Signup[];
  hours: HoursEntry[];
  hoursBatches: Map<string, HoursBatch>;
  hoursRequests: HoursRequest[];
  clubs: ClubSubmission[];
  audit: AuditEvent[];
  announcements: Announcement[];
  studentMessages: StudentMessage[];
  /** Mirrors public.notifications (0045_notifications.sql). */
  notifications: Notification[];
  /** Mirrors public.school_days (0035), keyed by local date; seeded from the same module as the SQL. */
  schoolDays: Map<string, SchoolDay>;
  /** Mirrors public.app_settings (0035). */
  settings: Map<string, unknown>;
  /** Mirrors public.asb_tables, asb_table_members and lta_records (0044). */
  asbTables: { id: string; name: string }[];
  tableMembers: { tableId: string; email: string }[];
  ltaPlans: { tableId: string; weekStart: string; plan: LtaPlan | null; recap: string[] | null; updatedBy: string; updatedAt: string }[];
  ltaRecords: { tableId: string; weekStart: string; markedBy: string; markedAt: string }[];
  /** Mirrors public.lta_rota and lta_skip_dates (0047). */
  ltaRota: { weekStart: string; tableId: string }[];
  ltaSkipDates: { day: string; reason: string | null; markedBy: string; markedAt: string }[];
  /** email -> registration-time profile (grade, student ID, ASB period,
   *  officer seat). The only place any of that is stored. */
  studentProfiles: Map<string, StudentProfile>;
  /** Email -> full name for every real person loaded by the one-time
   *  the historical import call (see /admin/import), independent of whether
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
  /** email -> roster identity row; mirrors public.roster (migration 0030). */
  roster: Map<string, RosterRecord>;
  /** Committed roster file imports, newest last; mirrors public.roster_imports. */
  rosterImports: { id: string; actor: string; fileName: string; counts: Record<string, number> }[];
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
  /** Next signups.seq (mirrors the 0031 identity column). */
  signupSeq: number;
  /** opportunities.confirmed_count per opportunity id (mirrors 0031). */
  confirmedCounts: Map<string, number>;
}

export function id(s: Store, prefix: string) {
  s.seq += 1;
  return `${prefix}_${s.seq.toString(36).padStart(4, "0")}`;
}

/** Recompute stored slot/seq and confirmed_count for one opportunity from its
 *  active signups: what the 0031 counter trigger plus waitlist promotion keep
 *  true. Idempotent, so a waitlist head is promoted exactly once, and callers
 *  run it synchronously after any change to the active set or capacity. */
export function reslot(s: Store, opportunityId: string): Signup[] {
  const opp = s.opportunities.find((o) => o.id === opportunityId);
  const active = s.signups.filter((x) => x.opportunityId === opportunityId && x.state === "active");
  for (const x of active) if (x.seq === undefined) x.seq = s.signupSeq++;
  let confirmed = 0;
  const promoted: Signup[] = [];
  for (const r of slotSignups(active, opp?.capacity ?? 0)) {
    const su = active.find((x) => x.id === r.id)!;
    if (su.slot === "waitlist" && r.slot === "confirmed") promoted.push(su);
    su.slot = r.slot;
    if (r.slot === "confirmed") confirmed++;
  }
  s.confirmedCounts.set(opportunityId, confirmed);
  return promoted;
}

/** Id for a parent event ("ev") or a series ("sr") — see Store.planSeq. */
export function planId(s: Store, prefix: "ev" | "sr" | "cr") {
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
export function wrapEvent(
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

export const ADMIN = REQUIRED_ADMIN_EMAILS[0];
export const DEMO_STUDENT = "atran12@students.esuhsd.org";
/** Documented demo-only fallback (see .env.example); students are unprivileged. */
export const DEMO_STUDENT_PASSWORD = "asb-demo-student";

export function seed(): Store {
  const s: Store = {
    accounts: new Map(),
    resetCodes: [],
    calendarTokens: [],
    events: [], series: [],
    crews: [], crewMembers: [], crewPractices: [],
    opportunities: [], signups: [], hours: [], hoursBatches: new Map(), hoursRequests: [], clubs: [], audit: [],
    announcements: [], studentMessages: [], notifications: [], studentProfiles: new Map(), triageDecisions: new Map(),
    triageSnoozedUntil: new Map(), triageHistory: [], importedPeople: new Map(),
    roster: new Map(), rosterImports: [],
    schoolDays: new Map(buildSchoolDaySeed().map((d) => [d.day, d])),
    settings: new Map(Object.entries(SEED_SETTINGS)),
    asbTables: [], tableMembers: [], ltaRecords: [], ltaPlans: [], ltaRota: [], ltaSkipDates: [],
    seq: 1000, planSeq: 2000, signupSeq: 1, confirmedCounts: new Map(),
  };
  // Seeded logins, so localhost and Vercel previews are click-through without
  // registering. Mock backend only — never happens against Supabase.
  // Staff/admin passwords come from MOCK_STAFF_PASSWORD. Locally (NODE_ENV !==
  // "production") an unset value falls back to the dev-only "asb-dev"; on a
  // deployed preview it does not, because a public preview URL plus a
  // password in this repo would hand out admin. No password, no staff logins.
  const clock = new Date();
  const ago = (h: number) => hoursAgo(h, clock);
  const now = ago(24 * 14);
  const staffPassword = process.env.MOCK_STAFF_PASSWORD?.trim()
    || (process.env.NODE_ENV === "production" ? null : "asb-dev");
  if (staffPassword) {
    const staffHash = seedPasswordHash(staffPassword);
    const adminEmails = new Set((process.env.ADMIN_EMAILS ?? "")
      .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));
    adminEmails.add(ADMIN); // The advisor always gets a seeded admin login.
    if (!process.env.ADMIN_EMAILS) adminEmails.add("imjoshuahwang@gmail.com");
    for (const email of adminEmails) {
      s.accounts.set(email, {
        email, name: email === ADMIN ? "ASB Advisor" : email === "imjoshuahwang@gmail.com" ? "Joshua Hwang" : email.split("@")[0],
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
    const createdAt = ago(24 * 7);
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
    ...seedSchoolShift(-3, 7.5, 2.5),
    capacity: 6, hoursValue: 3, color: paletteHex("Orange"), status: "closed",
  });
  const tue = op({
    title: "After-School Help", location: "Room 803", category: "Workroom",
    description: "General ASB workroom help: prep for Club Rush, poster hanging, whatever the day needs. Check in with the ASB advisor when you arrive.",
    ...seedSchoolShift(1, 15.5, 2),
    capacity: 8, hoursValue: 2, color: paletteHex("Navy"), status: "open",
  });
  op({
    title: "After-School Help", location: "Room 803", category: "Workroom",
    description: "General ASB workroom help. Check in with the ASB advisor when you arrive.",
    ...seedSchoolShift(2, 15.5, 2),
    capacity: 8, hoursValue: 2, color: paletteHex("Navy"), status: "open",
  });
  op({
    title: "After-School Help", location: "Room 803", category: "Workroom",
    description: "General ASB workroom help. Check in with the ASB advisor when you arrive.",
    ...seedSchoolShift(3, 15.5, 2),
    capacity: 8, hoursValue: 2, color: paletteHex("Navy"), status: "open",
  });
  op({
    title: "Club Rush Setup", location: "Quad", category: "Club support",
    description: "Set up tables and signage for Club Rush before lunch. Report to the ASB table at the top of the quad.",
    ...seedSchoolShift(4, 11.5, 1.5),
    capacity: 12, hoursValue: 1.5, color: paletteHex("Orange"), status: "open",
  });
  op({
    title: "HOCO Poster Painting", location: "Room 803", category: "Events",
    description: "Paint hallway posters for Homecoming week. Bring clothes you can get paint on.",
    ...seedSchoolShift(9, 15.5, 2),
    capacity: 10, hoursValue: 2, color: paletteHex("Purple"), status: "open",
  });
  const game = op({
    title: "Football Game Concessions", location: "Snack Shack", category: "Athletics",
    description: "Run the snack shack during the home opener. Two shifts rotate; you get a break at halftime.",
    ...seedSchoolShift(0, 15.5, 4),
    capacity: 6, hoursValue: 4, color: paletteHex("Green"), status: "open",
  });
  op({
    title: "Homecoming Dance Cleanup", location: "Gym", category: "Events",
    description: "Draft — date pending facilities confirmation.",
    ...seedSchoolShift(30, 15.5, 2),
    capacity: 15, hoursValue: 2, color: paletteHex("Blue"), status: "draft",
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
  // 0030: every student email hangs off a roster row, demo students included.
  roster.forEach(([email, name, grade], i) => {
    const [first, ...rest] = name.split(" ");
    s.roster.set(email, {
      email, studentId: String(99000001 + i), firstName: first, lastName: rest.join(" ") || "-",
      preferredName: null, gradeLevel: grade, active: true, source: "manual", importBatch: null,
    });
  });
  for (const [email, , grade] of roster) {
    if (!grade) continue;
    s.studentProfiles.set(email, {
      email, gradeLevel: grade, studentId: null, asbPeriod: null,
      officerScope: "none", officerRole: null,
    });
  }
  roster.forEach(([email, name, grade], i) => {
    const [firstName, ...rest] = name.split(" ");
    s.roster.set(email, {
      email, studentId: String(900001 + i), firstName, lastName: rest.join(" "),
      preferredName: null, gradeLevel: grade, active: true, source: "manual", importBatch: null,
    });
  });
  // Fill the football game (6 confirmed + 2 waitlist) to demo capacity.
  roster.forEach(([email, name], i) => {
    s.signups.push({
      id: id(s, "su"), opportunityId: game.id, studentEmail: email, studentName: name,
      state: "active", attended: null,
      createdAt: ago(48 - i),
    });
  });
  // The past event's roster is deliberately un-marked: attendance is what the
  // triage deck exists to clear, so the seed has to have some waiting.
  roster.slice(0, 4).forEach(([email, name], i) => {
    s.signups.push({
      id: id(s, "su"), opportunityId: past.id, studentEmail: email, studentName: name,
      state: "active", attended: null,
      createdAt: ago(96 - i),
    });
  });
  // A couple of signups on the Tuesday shift.
  for (const [email, name] of roster.slice(0, 3)) {
    s.signups.push({
      id: id(s, "su"), opportunityId: tue.id, studentEmail: email, studentName: name,
      state: "active", attended: null, createdAt: ago(30),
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
      source: "admin_manual", createdBy: ADMIN, createdAt: ago(24 * 10),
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
      reviewedAt: pending ? null : ago(40),
    });
  });

  const seededAudit: [string, string, string, string, string][] = [
    ["opportunity.create", "opportunity", game.id, `Created "${game.title}" (${game.capacity} spots)`, ago(24 * 7 - 1)],
    ["hours.adjust", "hours", "seed", "+9.5h for Casey Nguyen — Summer inventory + orientation", ago(24 * 10)],
    ["club.submit", "club", "seed", "Club form filed: Aerospace and Rocketry Club", ago(5)],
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
      createdBy: ADMIN, createdAt: ago(20), kind: "info",
    });
  }
  // A real week has things waiting on the ASB advisor: a pending hours request and a
  // student note. Fake people only.
  s.hoursRequests.push({
    id: id(s, "hq"), studentEmail: "blee34@students.esuhsd.org", studentName: "Bailey Lee", hours: 2,
    justification: "Helped Ms. Rivera hang spirit-week banners after school.",
    voucherNote: "Signed slip with Ms. Rivera", status: "pending", createdAt: ago(8),
    resolvedAt: null, resolvedBy: null,
  });
  // Dana is on the roster but in no signup, so the football-game fill above stays at 8.
  s.roster.set("dcruz21@students.esuhsd.org", {
    email: "dcruz21@students.esuhsd.org", studentId: "900009", firstName: "Dana", lastName: "Cruz",
    preferredName: null, gradeLevel: 11, active: true, source: "manual", importBatch: null,
  });
  s.hoursRequests.push({
    id: id(s, "hq"), studentEmail: "dcruz21@students.esuhsd.org", studentName: "Dana Cruz", hours: 1,
    justification: "Set up chairs for the club rush assembly.",
    voucherNote: null, status: "pending", createdAt: ago(5),
    resolvedAt: null, resolvedBy: null,
  });
  s.studentMessages.push({
    id: id(s, "sm"), studentEmail: "atran12@students.esuhsd.org",
    body: "Hi Alex, you're confirmed for the football concessions. Arrive 15 minutes early and check in at the Snack Shack.",
    author: "ASB Advisor", createdAt: ago(12), signupId: null,
  });
  // Playwright only (smoke/checkin-device.spec.ts, #186): the seed shifts sit at fixed
  // clock times, so the check-in window is rarely open. One live shift and two logged-in,
  // signed-up students per smoke project, so the phone and laptop runs never share state.
  if (process.env.SMOKE_LIVE_CHECKIN === "1") {
    const pairs: [string, number][] = [["phone", 1], ["laptop", 3]];
    const startMs = clock.getTime() - 10 * 60_000;
    for (const [project, first] of pairs) {
      const live = op({
        title: `Smoke check-in ${project}`, location: "Room 803", category: "Workroom",
        description: "Playwright check-in shift, in its check-in window right now (closed so the board never offers it).",
        startsAt: new Date(startMs).toISOString(), endsAt: new Date(startMs + 2 * 3_600_000).toISOString(),
        capacity: 4, hoursValue: 1, color: paletteHex("Navy"), status: "closed",
      });
      for (const [email, name] of roster.slice(first, first + 2)) {
        s.accounts.set(email, {
          email, name, passwordHash: seedPasswordHash(process.env.MOCK_STUDENT_PASSWORD?.trim() || DEMO_STUDENT_PASSWORD),
          role: "student", sessionGeneration: 1, status: "active", createdAt: now, updatedAt: now,
        });
        s.signups.push({
          id: id(s, "su"), opportunityId: live.id, studentEmail: email, studentName: name,
          state: "active", attended: null, createdAt: ago(1),
        });
      }
    }
  }
  for (const o of s.opportunities) reslot(s, o.id);
  return s;
}

/** Restore the seed (tests and the preview's reset). */
export function resetMockStore(): Store {
  g.__asbStore = seed();
  return g.__asbStore;
}

const g = globalThis as unknown as { __asbStore?: Store };
export function store(): Store {
  if (!g.__asbStore) g.__asbStore = seed();
  return g.__asbStore;
}

export function log(s: Store, actor: string, action: string, entity: string, entityId: string, detail: string) {
  s.audit.unshift({ id: id(s, "au"), actor, action, entity, entityId, detail, at: new Date().toISOString() });
}
