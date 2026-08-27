// In-memory backend with realistic seed data. Survives HMR via globalThis.
// This is what every page runs on until DATA_BACKEND=supabase exists.

import type {
  AsbMessage, AsbTask, AuditEvent, ClubSubmission, HoursEntry, Opportunity,
  OpportunityWithCounts, PaperworkItem, ResolvedSignup, Signup, Leaderboard,
} from "../types";
import type { DataAPI } from "./index";

interface Store {
  opportunities: Opportunity[];
  signups: Signup[];
  hours: HoursEntry[];
  clubs: ClubSubmission[];
  audit: AuditEvent[];
  tasks: AsbTask[];
  messages: AsbMessage[];
  paperwork: PaperworkItem[];
  seq: number;
}

function id(s: Store, prefix: string) {
  s.seq += 1;
  return `${prefix}_${s.seq.toString(36).padStart(4, "0")}`;
}

const ADMIN = "phamm@esuhsd.org";

function seed(): Store {
  const s: Store = { opportunities: [], signups: [], hours: [], clubs: [], audit: [], tasks: [], messages: [], paperwork: [], seq: 1000 };
  const op = (o: Omit<Opportunity, "id" | "createdAt" | "createdBy">): Opportunity => {
    const full: Opportunity = { ...o, id: id(s, "op"), createdBy: ADMIN, createdAt: "2026-08-20T09:00:00Z" };
    s.opportunities.push(full);
    return full;
  };
  const tue = op({
    title: "After-School Help — Mr. Pham", location: "Room 803",
    description: "General ASB workroom help: prep for Club Rush, poster hanging, whatever the day needs. Check in with Mr. Pham when you arrive.",
    startsAt: "2026-08-25T22:40:00Z", endsAt: "2026-09-26T00:30:00Z",
    capacity: 8, hoursValue: 2, color: "#3b5bdb", status: "open",
  });
  op({
    title: "After-School Help — Mr. Pham", location: "Room 803",
    description: "General ASB workroom help. Check in with Mr. Pham when you arrive.",
    startsAt: "2026-08-26T22:40:00Z", endsAt: "2026-08-27T00:30:00Z",
    capacity: 8, hoursValue: 2, color: "#3b5bdb", status: "open",
  });
  op({
    title: "After-School Help — Mr. Pham", location: "Room 803",
    description: "General ASB workroom help. Check in with Mr. Pham when you arrive.",
    startsAt: "2026-08-27T22:40:00Z", endsAt: "2026-08-28T00:30:00Z",
    capacity: 8, hoursValue: 2, color: "#3b5bdb", status: "open",
  });
  op({
    title: "Club Rush Setup", location: "Quad",
    description: "Set up tables and signage for Club Rush before lunch. Report to the ASB table at the top of the quad.",
    startsAt: "2026-08-28T18:30:00Z", endsAt: "2026-08-28T20:00:00Z",
    capacity: 12, hoursValue: 1.5, color: "#e8590c", status: "open",
  });
  op({
    title: "HOCO Poster Painting", location: "Room 803",
    description: "Paint hallway posters for Homecoming week. Bring clothes you can get paint on.",
    startsAt: "2026-09-02T22:40:00Z", endsAt: "2026-09-03T00:40:00Z",
    capacity: 10, hoursValue: 2, color: "#9c36b5", status: "open",
  });
  const game = op({
    title: "Football Game Concessions", location: "Snack Shack",
    description: "Run the snack shack during the home opener. Two shifts rotate; you get a break at halftime.",
    startsAt: "2026-08-29T00:00:00Z", endsAt: "2026-08-29T04:00:00Z",
    capacity: 6, hoursValue: 4, color: "#2f9e44", status: "open",
  });
  op({
    title: "Homecoming Dance Cleanup", location: "Gym",
    description: "Draft — date pending facilities confirmation.",
    startsAt: "2026-09-27T05:00:00Z", endsAt: "2026-09-27T07:00:00Z",
    capacity: 15, hoursValue: 2, color: "#1971c2", status: "draft",
  });

  // Demo students (fake names on purpose — never seed real students).
  const roster: [string, string][] = [
    ["atran12@students.esuhsd.org", "Alex Tran"],
    ["blee34@students.esuhsd.org", "Bailey Lee"],
    ["cnguyen56@students.esuhsd.org", "Casey Nguyen"],
    ["dpatel78@students.esuhsd.org", "Devan Patel"],
    ["egarcia90@students.esuhsd.org", "Elena Garcia"],
    ["fkim11@students.esuhsd.org", "Felix Kim"],
    ["gsingh22@students.esuhsd.org", "Gia Singh"],
    ["hchavez33@students.esuhsd.org", "Hugo Chavez-Reyes"],
  ];
  // Fill the football game (6 confirmed + 2 waitlist) to demo capacity.
  roster.forEach(([email, name], i) => {
    s.signups.push({
      id: id(s, "su"), opportunityId: game.id, studentEmail: email, studentName: name,
      state: "active", attended: null, wantsReminder: i % 2 === 0,
      createdAt: `2026-08-21T0${i}:15:00Z`,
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
    const changed = Object.keys(patch).filter((k) => (before as unknown as Record<string, unknown>)[k] !== (o as unknown as Record<string, unknown>)[k]);
    log(s, actor, "opportunity.update", "opportunity", o.id, `Edited "${o.title}": ${changed.join(", ") || "no-op"}`);
    return o;
  },
  async deleteOpportunity(oid, actor) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    if (!o) return;
    s.opportunities = s.opportunities.filter((x) => x.id !== oid);
    log(s, actor, "opportunity.delete", "opportunity", oid, `Deleted "${o.title}"`);
  },

  async signUp({ opportunityId, studentEmail, studentName, wantsReminder }) {
    const s = store();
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
    return mine.map((x) => ({
      ...resolve(s, x.opportunityId).find((r) => r.id === x.id)!,
      opportunity: s.opportunities.find((o) => o.id === x.opportunityId)!,
    }));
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
        hours: opp.hoursValue, source: "attendance", createdBy: actor,
        createdAt: new Date().toISOString(),
      });
    } else if (!attended && existing) {
      s.hours = s.hours.filter((h) => h.signupId !== signupId);
    }
    log(s, actor, "signup.attendance", "signup", signupId,
      `${su.studentName}: ${attended ? `attended (+${opp?.hoursValue ?? 0}h)` : "marked not attended"}`);
  },

  async listStudents() {
    const s = store();
    const known = new Map<string, string>();
    for (const su of s.signups) known.set(su.studentEmail, su.studentName);
    for (const h of s.hours) known.set(h.studentEmail, h.studentName);
    return [...known.entries()]
      .map(([email, name]) => ({
        email, name,
        totalHours: s.hours.filter((h) => h.studentEmail === email).reduce((t, h) => t + h.hours, 0),
      }))
      .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name));
  },
  async getHours(studentEmail) {
    const s = store();
    const entries = s.hours
      .filter((h) => h.studentEmail === studentEmail)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { entries, total: entries.reduce((t, h) => t + h.hours, 0) };
  },
  async adjustHours({ studentEmail, studentName, hours, note, actor, source }) {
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
  async leaderboard() {
    const s = store();
    const totals = new Map<string, { name: string; hours: number }>();
    for (const h of s.hours) {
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
    const lb: Leaderboard = {
      topEarner: ranked[0] ? { displayName: disp(ranked[0].name), hours: ranked[0].hours } : null,
      classAverage: Math.round(avg * 10) / 10,
      top: ranked.slice(0, 5).map((r) => ({ displayName: disp(r.name), hours: r.hours })),
    };
    return lb;
  },

  async submitClubForm(input) {
    const s = store();
    const c: ClubSubmission = { ...input, id: id(s, "cl"), createdAt: new Date().toISOString() };
    s.clubs.push(c);
    log(s, input.submittedBy, "club.submit", "club", c.id, `Club form filed: ${c.clubName}`);
    return c;
  },
  async listClubForms() {
    const s = store();
    return [...s.clubs].sort((a, b) => a.clubName.localeCompare(b.clubName));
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
    if (!task) throw new Error("task not found");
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
    if (!item) throw new Error("paperwork item not found");
    item.state = state;
    log(s, actor, "paperwork.state", "paperwork", item.id, `Moved "${item.title}" to ${state.replaceAll("_", " ")}`);
    return item;
  },
};
