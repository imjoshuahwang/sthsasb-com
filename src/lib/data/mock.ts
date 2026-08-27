// In-memory backend seeded with the REAL ASB roster and hours history
// (see ./seed/roster.ts, imported from the district export). Survives HMR
// via globalThis. This is what runs until DATA_BACKEND=supabase.

import type {
  Account, AccountRole, AuditEvent, ClubSubmission, HoursEntry, Opportunity,
  OpportunityWithCounts, PasswordResetRequest, ResolvedSignup, Signup,
} from "../types";
import type { DataAPI } from "./index";
import { roundUpHours } from "../hours";
import { isSignupWindowClosed, SIGNUP_CLOSE_HOURS_BEFORE } from "../signup-policy";
import { hashPassword } from "../auth/passwords";
import { SEED_STUDENTS, SEED_STAFF, SEED_HOURS } from "./seed/roster";

interface Store {
  opportunities: Opportunity[];
  signups: Signup[];
  hours: HoursEntry[];
  accounts: Account[];
  clubs: ClubSubmission[];
  resets: PasswordResetRequest[];
  audit: AuditEvent[];
  seq: number;
}

function id(s: Store, prefix: string) {
  s.seq += 1;
  return `${prefix}_${s.seq.toString(36).padStart(4, "0")}`;
}

const ADMIN = "phamma@esuhsd.org";
/** Everyone's starting password until they change it. Told to students in class. */
const DEFAULT_PASSWORD = "saints2026";

function seed(): Store {
  const s: Store = {
    opportunities: [], signups: [], hours: [], accounts: [], resets: [], clubs: [],
    audit: [], seq: 1000,
  };

  // --- Accounts: one per real person in the export ------------------------
  // Students and staff both start on a shared default password; staff can also
  // get in with the staff code. Hash once and reuse — scrypt is deliberately
  // slow, and 162 hashes at boot would stall the first request.
  const sharedHash = hashPassword(DEFAULT_PASSWORD);
  const addAccount = (email: string, name: string, role: AccountRole) => {
    s.accounts.push({
      id: id(s, "ac"), email: email.toLowerCase(), name, role,
      passwordHash: sharedHash, mustChangePassword: false,
      createdAt: "2026-08-01T08:00:00Z", lastLoginAt: null,
    });
  };
  for (const [email, name] of SEED_STAFF) addAccount(email, name, "staff");
  for (const [email, name] of SEED_STUDENTS) addAccount(email, name, "student");
  if (!s.accounts.some((a) => a.email === ADMIN)) addAccount(ADMIN, "Mac Pham", "staff");

  // --- Hours history from the export -------------------------------------
  for (const [email, name, hours, title, isoDate] of SEED_HOURS) {
    s.hours.push({
      id: id(s, "hr"), studentEmail: email, studentName: name,
      signupId: null, opportunityId: null, opportunityTitle: title,
      hours, source: "admin_manual", note: "Imported from district activity export",
      createdBy: ADMIN, createdAt: `${isoDate}T17:00:00Z`,
    });
  }

  // --- A few upcoming shifts so students have something to sign up for ----
  const op = (o: Omit<Opportunity, "id" | "createdAt" | "createdBy">): Opportunity => {
    const full: Opportunity = { ...o, id: id(s, "op"), createdBy: ADMIN, createdAt: "2026-08-20T09:00:00Z" };
    s.opportunities.push(full);
    return full;
  };
  op({
    title: "After-School Help — Mr. Pham", location: "Room 803",
    description: "General ASB workroom help: prep for Club Rush, poster hanging, whatever the day needs. Check in with Mr. Pham when you arrive.",
    startsAt: "2026-08-27T22:40:00Z", endsAt: "2026-08-28T00:30:00Z",
    capacity: 8, hoursValue: 2, color: "#3b5bdb", status: "open",
  });
  op({
    title: "Club Rush Setup", location: "Quad",
    description: "Set up tables and signage for Club Rush before lunch. Report to the ASB table at the top of the quad.",
    startsAt: "2026-08-28T18:30:00Z", endsAt: "2026-08-28T20:00:00Z",
    capacity: 12, hoursValue: 1.5, color: "#e8590c", status: "open",
  });
  const game = op({
    title: "Football Game — Gate & Concessions", location: "Frank Bautista Stadium",
    description: "Run the snack shack and gate during the home opener. Two shifts rotate; you get a break at halftime.",
    startsAt: "2026-08-29T00:00:00Z", endsAt: "2026-08-29T04:00:00Z",
    capacity: 6, hoursValue: 4, color: "#2f9e44", status: "open",
  });
  op({
    title: "HOCO Poster Painting", location: "Room 803",
    description: "Paint hallway posters for Homecoming week. Bring clothes you can get paint on.",
    startsAt: "2026-09-02T22:40:00Z", endsAt: "2026-09-03T00:40:00Z",
    capacity: 10, hoursValue: 2, color: "#9c36b5", status: "open",
  });

  // Three weeks of shifts that have already happened. Without these the
  // dashboard's activity heat map, the audit log and the "still unverified
  // from earlier" path all render empty on a fresh install, which makes them
  // look broken rather than new.
  const past = [
    op({
      title: "Registration Day — Table B", location: "Gym",
      description: "Hand out schedules and ASB cards at the B-L table.",
      startsAt: "2026-08-05T15:00:00Z", endsAt: "2026-08-05T20:00:00Z",
      capacity: 10, hoursValue: 5, color: "#1c7ed6", status: "closed",
    }),
    op({
      title: "Welcome Week Banner Painting", location: "Room 803",
      description: "Paint the four hallway banners for the first day.",
      startsAt: "2026-08-10T22:30:00Z", endsAt: "2026-08-11T00:30:00Z",
      capacity: 8, hoursValue: 2, color: "#ae3ec9", status: "closed",
    }),
    op({
      title: "Freshman Orientation Guides", location: "Quad",
      description: "Walk incoming freshmen through their schedules.",
      startsAt: "2026-08-12T16:00:00Z", endsAt: "2026-08-12T19:00:00Z",
      capacity: 12, hoursValue: 3, color: "#0ca678", status: "closed",
    }),
    op({
      title: "ASB Storage Inventory", location: "Room 803 closet",
      description: "Count and label everything before Club Rush.",
      startsAt: "2026-08-18T22:30:00Z", endsAt: "2026-08-19T00:30:00Z",
      capacity: 6, hoursValue: 2, color: "#f76707", status: "closed",
    }),
    op({
      title: "Back-to-School Night Setup", location: "MPR",
      description: "Chairs, signage and the ASB merch table.",
      startsAt: "2026-08-24T23:00:00Z", endsAt: "2026-08-25T01:00:00Z",
      capacity: 8, hoursValue: 2, color: "#d6336c", status: "closed",
    }),
  ];

  // Seed a handful of signups on the football game so a roster exists to grade.
  SEED_STUDENTS.slice(0, 8).forEach(([email, name], i) => {
    s.signups.push({
      id: id(s, "su"), opportunityId: game.id, studentEmail: email, studentName: name,
      state: "active", attended: null, wantsReminder: false,
      createdAt: `2026-08-21T0${i}:15:00Z`,
    });
  });

  // Historical signups on those past shifts. Most are confirmed and attended
  // (which is what creates the hours rows and the attendance audit trail);
  // the Back-to-School Night roster is deliberately left unverified so the
  // "still unverified from earlier" path on /admin/today has something real
  // to show.
  const historical: [Opportunity, number[], boolean | null, string][] = [
    [past[0], [0, 1, 2, 3, 4, 5], true, "2026-08-03"],
    [past[1], [0, 2, 4, 6], true, "2026-08-08"],
    [past[2], [1, 3, 5, 7], true, "2026-08-10"],
    [past[3], [0, 1, 4], true, "2026-08-16"],
    [past[4], [2, 3, 5, 6], null, "2026-08-22"],
  ];
  for (const [opp, indices, attended, signedUpOn] of historical) {
    indices.forEach((idx, n) => {
      const [email, name] = SEED_STUDENTS[idx];
      const su: Signup = {
        id: id(s, "su"), opportunityId: opp.id, studentEmail: email, studentName: name,
        state: "active", attended, wantsReminder: n % 3 === 0,
        createdAt: `${signedUpOn}T${String(15 + n).padStart(2, "0")}:20:00Z`,
      };
      s.signups.push(su);
      if (attended) {
        s.hours.push({
          id: id(s, "hr"), studentEmail: email, studentName: name,
          signupId: su.id, opportunityId: opp.id, opportunityTitle: opp.title,
          hours: roundUpHours(opp.hoursValue), source: "attendance", createdBy: ADMIN,
          createdAt: `${opp.endsAt.slice(0, 10)}T21:00:00Z`,
        });
        log(s, ADMIN, "signup.attendance", "signup", su.id,
          `${name}: attended (+${roundUpHours(opp.hoursValue)}h)`,
          `${opp.endsAt.slice(0, 10)}T21:00:00Z`);
      }
      log(s, email, "signup.create", "signup", su.id, `${name} signed up (confirmed)`, su.createdAt);
    });
    log(s, ADMIN, "opportunity.create", "opportunity", opp.id,
      `Created "${opp.title}" (${opp.capacity} spots)`, "2026-08-01T17:00:00Z");
  }

  // The 12 clean 26-27 club submissions (real rows, Aug 2026 timestamps —
  // the block of the CSV whose submitter column checks out).
  const clubs: [string, string, string, string, string, string][] = [
    ["Hands-on Healthcare", "Mr. Ryan", "Madison Matsui & Riya Mohari", "hohc.sths@gmail.com", "Every other Wednesday @ lunch", "Room 413"],
    ["HSAFP", "Sara Bourbour", "Sieun Kwon", "kwonsieun9470@students.esuhsd.org", "Thursday Lunch", "Room 402"],
    ["Reading Club", "Christine Szelong", "Manuel Searcy", "", "Every Thursday during lunch", "Room 401"],
    ["EconVenture", "Mr. Niazmand", "Siyan Mu", "musiyan1351@students.esuhsd.org", "Tue or Wed at lunch", "Room 505 / Room 201"],
    ["Model United Nations", "Bryan Phipps", "Siyan Mu", "sg@scvmun.com", "Wed 3-5pm, Thu lunch", "Rooms 217/218"],
    ["History Club", "Bryan Phipps", "Siyan Mu", "", "Every second Monday after 7th", "Room 217"],
    ["STHS Book Club", "Benjamin Chang", "Isabella Wong", "", "Every Tuesday during lunch", "Library"],
    ["Biocritters", "Brendan O'Connor", "Amaris Balandra", "biocrittersst@gmail.com", "Every other Wednesday at lunch", "Room 525"],
    ["Arts N Crafts", "Autumn Juhl", "Kayla Nguyen, Sunny Liu", "artclubsths@gmail.com", "Every other Thursday at lunch", "Room 105"],
    ["Saintly Magazine", "Brendan O'Connor", "Kayla Nguyen", "thesaintlymagazine@gmail.com", "Tuesdays at first break; monthly", "Room 302"],
    ["Women Empowerment Club", "Jayson Chang", "Ajooni Mendenhall", "sthsweclub@gmail.com", "Every other Friday at lunch", "Room 201"],
    ["Aerospace and Rocketry Club", "Ms. Krempasky", "Arav Kumar", "arav13579kumar@gmail.com", "Wednesdays 3:00-3:30", "Room 503"],
  ];
  for (const [clubName, advisor1, presidentName, clubEmail, meetingSchedule, meetingLocation] of clubs) {
    s.clubs.push({
      id: id(s, "cl"), clubName, advisor1, presidentName, clubEmail,
      presidentPhone: "on file", presidentEmail: "on file",
      socialHandle: null, meetingSchedule, meetingLocation,
      submittedBy: "seed@sthsasb.com", schoolYear: "2026-27",
      createdAt: "2026-08-20T12:00:00Z", advisor2: null,
    });
  }

  // log() unshifts, so seeding in chronological order leaves the list
  // backwards. One sort at the end restores the newest-first contract every
  // reader of s.audit assumes.
  s.audit.sort((a, b) => b.at.localeCompare(a.at));
  return s;
}

const g = globalThis as unknown as { __asbStoreV3?: Store };
function store(): Store {
  if (!g.__asbStoreV3) g.__asbStoreV3 = seed();
  return g.__asbStoreV3;
}

/** `at` exists for the seed, which needs its rows dated when they happened rather than when the process booted. */
function log(s: Store, actor: string, action: string, entity: string, entityId: string, detail: string, at?: string) {
  s.audit.unshift({ id: id(s, "au"), actor, action, entity, entityId, detail, at: at ?? new Date().toISOString() });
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
  return { ...o, confirmedCount: confirmed, waitlistCount: r.length - confirmed, spotsLeft: Math.max(0, o.capacity - confirmed) };
}

type Window = { startsAt: string; endsAt: string } | undefined;
/** Semester filter: an entry counts when its calendar day is inside the window. */
function inWindow(h: HoursEntry, w: Window): boolean {
  if (!w) return true;
  const day = h.createdAt.slice(0, 10);
  return day >= w.startsAt && day <= w.endsAt;
}

export const mockDb: DataAPI = {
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
    const o: Opportunity = { ...input, id: id(s, "op"), createdAt: new Date().toISOString() };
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
    const changed = Object.keys(patch).filter(
      (k) => (before as unknown as Record<string, unknown>)[k] !== (o as unknown as Record<string, unknown>)[k],
    );
    log(s, actor, "opportunity.update", "opportunity", o.id, `Edited "${o.title}": ${changed.join(", ") || "no-op"}`);
    return o;
  },
  async deleteOpportunity(oid, actor) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    if (!o) return;
    s.opportunities = s.opportunities.filter((x) => x.id !== oid);
    const dropped = s.signups.filter((x) => x.opportunityId === oid).length;
    s.signups = s.signups.filter((x) => x.opportunityId !== oid);
    for (const h of s.hours) if (h.opportunityId === oid) h.opportunityId = null;
    log(s, actor, "opportunity.delete", "opportunity", oid,
      `Deleted "${o.title}"${dropped ? ` (removed ${dropped} signup${dropped === 1 ? "" : "s"}; awarded hours kept)` : ""}`);
  },

  async signUp({ opportunityId, studentEmail, studentName, wantsReminder }) {
    const s = store();
    const existing = s.signups.find(
      (x) => x.opportunityId === opportunityId && x.studentEmail === studentEmail && x.state === "active",
    );
    if (existing) return resolve(s, opportunityId).find((x) => x.id === existing.id)!;
    const opp = s.opportunities.find((o) => o.id === opportunityId);
    if (opp && isSignupWindowClosed(opp.startsAt, Date.now())) {
      throw new Error(`Signups closed ${SIGNUP_CLOSE_HOURS_BEFORE}h before the shift starts.`);
    }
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
  async cancelSignup({ signupId, actor, asAdmin, reason }) {
    const s = store();
    const su = s.signups.find((x) => x.id === signupId);
    if (!su || su.state !== "active") return;
    su.state = asAdmin ? "removed_admin" : "cancelled_self";
    su.stateChangedBy = actor;
    su.stateReason = reason ?? null;
    log(s, actor, asAdmin ? "signup.remove" : "signup.cancel", "signup", su.id,
      `${asAdmin ? "Removed" : "Cancelled"} ${su.studentName}${reason ? ` — ${reason}` : ""}`);
  },
  async listSignups(opportunityId) {
    return resolve(store(), opportunityId);
  },
  async listSignupsForStudent(studentEmail) {
    const s = store();
    const mine = s.signups.filter((x) => x.studentEmail === studentEmail && x.state === "active");
    return mine.flatMap((x) => {
      const opportunity = s.opportunities.find((o) => o.id === x.opportunityId);
      const resolved = resolve(s, x.opportunityId).find((r) => r.id === x.id);
      if (!opportunity || !resolved) return [];
      return [{ ...resolved, opportunity }];
    });
  },
  async setAttendance({ signupId, attended, actor }) {
    const s = store();
    const su = s.signups.find((x) => x.id === signupId);
    if (!su) throw new Error("signup not found");
    su.attended = attended;
    const opp = s.opportunities.find((o) => o.id === su.opportunityId);
    const existing = s.hours.find((h) => h.signupId === signupId);
    if (attended && !existing && opp) {
      s.hours.push({
        id: id(s, "hr"), studentEmail: su.studentEmail, studentName: su.studentName,
        signupId, opportunityId: opp.id, opportunityTitle: opp.title,
        // Mr. Pham's rule: credited hours always land on a whole hour.
        hours: roundUpHours(opp.hoursValue), source: "attendance", createdBy: actor,
        createdAt: new Date().toISOString(),
      });
    } else if (!attended && existing) {
      s.hours = s.hours.filter((h) => h.signupId !== signupId);
    }
    log(s, actor, "signup.attendance", "signup", signupId,
      `${su.studentName}: ${attended ? `attended (+${roundUpHours(opp?.hoursValue ?? 0)}h)` : "marked not attended"}`);
  },

  async getHours(studentEmail, window) {
    const s = store();
    const entries = s.hours
      .filter((h) => h.studentEmail === studentEmail && inWindow(h, window))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { entries, total: round(entries.reduce((t, h) => t + h.hours, 0)) };
  },
  async listStudents(window) {
    const s = store();
    const known = new Map<string, string>();
    for (const a of s.accounts) if (a.role === "student") known.set(a.email, a.name);
    for (const su of s.signups) known.set(su.studentEmail, su.studentName);
    for (const h of s.hours) known.set(h.studentEmail, h.studentName);
    const totals = new Map<string, number>();
    for (const h of s.hours) {
      if (!inWindow(h, window)) continue;
      totals.set(h.studentEmail, (totals.get(h.studentEmail) ?? 0) + h.hours);
    }
    return [...known.entries()]
      .map(([email, name]) => ({ email, name, totalHours: round(totals.get(email) ?? 0) }))
      .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name));
  },
  async adjustHours({ studentEmail, studentName, hours, note, actor, occurredAt }) {
    const s = store();
    const h: HoursEntry = {
      id: id(s, "hr"), studentEmail, studentName, hours,
      note: note ?? null, source: "admin_manual", createdBy: actor,
      createdAt: occurredAt ?? new Date().toISOString(),
    };
    s.hours.push(h);
    log(s, actor, "hours.adjust", "hours", h.id,
      `${hours >= 0 ? "+" : ""}${hours}h for ${studentName}${note ? ` — ${note}` : ""}`);
    return h;
  },
  async leaderboard(window) {
    const s = store();
    const studentEmails = new Set(s.accounts.filter((a) => a.role === "student").map((a) => a.email));
    const totals = new Map<string, { name: string; hours: number }>();
    for (const h of s.hours) {
      if (!inWindow(h, window)) continue;
      if (studentEmails.size && !studentEmails.has(h.studentEmail)) continue;
      const t = totals.get(h.studentEmail) ?? { name: h.studentName, hours: 0 };
      t.hours += h.hours;
      totals.set(h.studentEmail, t);
    }
    const ranked = [...totals.values()].sort((a, b) => b.hours - a.hours);
    const disp = (n: string) => {
      const p = n.trim().split(/\s+/);
      return p.length === 1 ? p[0] : `${p[0]} ${p[p.length - 1][0].toUpperCase()}.`;
    };
    const avg = ranked.length ? ranked.reduce((t, r) => t + r.hours, 0) / ranked.length : 0;
    return {
      topEarner: ranked[0] ? { displayName: disp(ranked[0].name), hours: ranked[0].hours } : null,
      // Rounded up, not to one decimal: "the class average is 5h" is a number
      // students can act on; "4.9h" invites arguing about the tenth.
      classAverage: roundUpHours(avg),
      top: ranked.slice(0, 5).map((r) => ({ displayName: disp(r.name), hours: r.hours })),
    };
  },
  async listHoursDates() {
    return store().hours.map((h) => h.createdAt);
  },

  async getAccount(email) {
    return store().accounts.find((a) => a.email === email.trim().toLowerCase()) ?? null;
  },
  async createAccount({ email, name, role, passwordHash }) {
    const s = store();
    const key = email.trim().toLowerCase();
    if (s.accounts.some((a) => a.email === key)) throw new Error("An account with that email already exists.");
    const account: Account = {
      id: id(s, "ac"), email: key, name, role, passwordHash,
      mustChangePassword: false, createdAt: new Date().toISOString(), lastLoginAt: null,
    };
    s.accounts.push(account);
    log(s, key, "account.create", "account", account.id, `${name} created a ${role} account`);
    return account;
  },
  async updateAccount(email, patch) {
    const s = store();
    const a = s.accounts.find((x) => x.email === email.trim().toLowerCase());
    if (!a) throw new Error("account not found");
    Object.assign(a, patch);
    return a;
  },
  async listAccounts(role) {
    const s = store();
    return s.accounts
      .filter((a) => (role ? a.role === role : true))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  async createResetRequest({ email, name }) {
    const s = store();
    const key = email.trim().toLowerCase();
    const open = s.resets.find((r) => r.email === key && r.status === "pending");
    if (open) return open;
    const req: PasswordResetRequest = {
      id: id(s, "rr"), email: key, name, status: "pending",
      requestedAt: new Date().toISOString(), decidedAt: null, decidedBy: null, tempPassword: null,
    };
    s.resets.unshift(req);
    log(s, key, "reset.request", "account", key, `${name} asked for a password reset`);
    return req;
  },
  async listResetRequests(status) {
    const s = store();
    return s.resets
      .filter((r) => (status ? r.status === status : true))
      .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  },
  async decideResetRequest({ id: rid, approve, actor, tempPassword, passwordHash }) {
    const s = store();
    const req = s.resets.find((r) => r.id === rid);
    if (!req) throw new Error("reset request not found");
    req.status = approve ? "approved" : "denied";
    req.decidedAt = new Date().toISOString();
    req.decidedBy = actor;
    if (approve && tempPassword && passwordHash) {
      req.tempPassword = tempPassword;
      const acct = s.accounts.find((a) => a.email === req.email);
      if (acct) {
        acct.passwordHash = passwordHash;
        acct.mustChangePassword = true;
      }
    }
    log(s, actor, approve ? "reset.approve" : "reset.deny", "account", req.email,
      `${approve ? "Approved" : "Denied"} password reset for ${req.name}`);
    return req;
  },

  async listClubForms() {
    return [...store().clubs].sort((a, b) => a.clubName.localeCompare(b.clubName));
  },

  async listAudit(limit = 100) {
    return store().audit.slice(0, limit);
  },
};

/** Hours are quarter-hour values; keep totals free of float dust. */
function round(n: number): number {
  return Math.round(n * 100) / 100;
}
