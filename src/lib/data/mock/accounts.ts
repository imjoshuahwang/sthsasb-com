import type { Account, StudentProfile, StudentSummary } from "../../types";
import type { DataAPI } from "../api";
import { rosterIdentity, rosterIdentityFromName } from "../core/roster";
import { earnedEntries } from "../derive";
import { DataRejection, ROSTER_MISSING_MESSAGE } from "../errors";
import { deleteRosterRow } from "./helpers";
import { store, log } from "./store";
import { RESET_CODE_MAX_ATTEMPTS, RESET_CODE_TTL_MS, resetCodeNoStudent, resetCodeRejected } from "../errors";
import { toGradeLevel } from "../../students";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const live = (r: { usedAt?: number; revokedAt?: number }) => r.usedAt === undefined && r.revokedAt === undefined;

export const accountsDb: Pick<DataAPI, "getAccount" | "bumpSessionGeneration" | "createAccount" | "issueResetCode" | "redeemResetCode" | "setAccountPassword" | "setAccountStatus" | "matchRoster" | "rosterIdentity" | "hasRosterRow" | "getSignupGrade" | "listPendingStaff" | "permanentlyDeleteStudent" | "setAccountName" | "renameStudentEmail" | "listStudents" | "getStudentProfile" | "setStudentProfile" | "setStudentGrade"> = {
  async getAccount(email) {
    return store().accounts.get(email.trim().toLowerCase()) ?? null;
  },
  async getSignupGrade(email) {
    const row = store().roster.get(email.trim().toLowerCase());
    return row?.active ? { gradeLevel: toGradeLevel(row.gradeLevel) } : null;
  },
  async bumpSessionGeneration(email) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const existing = s.accounts.get(normalized);
    if (!existing) return;
    s.accounts.set(normalized, { ...existing, sessionGeneration: existing.sessionGeneration + 1, updatedAt: new Date().toISOString() });
  },
  async createAccount({ email, name, passwordHash, role }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    if (s.accounts.has(normalized)) throw new Error("An account with that email already exists.");
    const now = new Date().toISOString();
    const account: Account = {
      email: normalized, name, passwordHash, role, sessionGeneration: 1, status: role === "staff" ? "pending" : "active", createdAt: now, updatedAt: now,
    };
    s.accounts.set(normalized, account);
    log(s, normalized, "account.create", "account", normalized, `Account created: ${name}`);
    return account;
  },
  async issueResetCode({ email, codeHash, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    if (s.accounts.get(normalized)?.role !== "student") throw resetCodeNoStudent();
    const now = Date.now();
    for (const r of s.resetCodes) if (r.email === normalized && live(r)) r.revokedAt = now;
    s.resetCodes.push({ email: normalized, codeHash: hex(codeHash), issuedBy: actor.trim().toLowerCase(), issuedAt: now, expiresAt: now + RESET_CODE_TTL_MS, attempts: 0 });
    log(s, actor.trim().toLowerCase(), "account.reset_code_issued", "account", normalized, "Reset code issued");
    return { expiresAt: new Date(now + RESET_CODE_TTL_MS).toISOString() };
  },
  async redeemResetCode({ email, codeHash, passwordHash }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const account = s.accounts.get(normalized);
    const row = s.resetCodes.find((r) => r.email === normalized && live(r));
    if (!account || account.status !== "active" || account.role !== "student" || !row || row.expiresAt <= Date.now() || row.attempts >= RESET_CODE_MAX_ATTEMPTS) throw resetCodeRejected();
    if (row.codeHash !== hex(codeHash)) { row.attempts += 1; throw resetCodeRejected(); }
    row.usedAt = Date.now();
    s.accounts.set(normalized, { ...account, passwordHash, sessionGeneration: account.sessionGeneration + 1, updatedAt: new Date().toISOString() });
    log(s, normalized, "account.reset_code_used", "account", normalized, "Password reset with a one-time code");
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
  async matchRoster({ email, studentId }) {
    const normalized = email.trim().toLowerCase();
    const id = studentId.trim();
    if (!id) return false;
    const rostered = store().roster.get(normalized);
    if (rostered?.studentId === id) return true;
    return store().studentProfiles.get(normalized)?.studentId === id;
  },
  async rosterIdentity({ email, studentId }) {
    const id = studentId.trim();
    if (!id) return null;
    const normalized = email.trim().toLowerCase();
    const s = store();
    const row = s.roster.get(normalized);
    if (row?.studentId === id) return rosterIdentity(row);
    // Same set matchRoster accepts: an existing student profile with this ID.
    const profile = s.studentProfiles.get(normalized);
    if (profile?.studentId !== id) return null;
    const name = s.accounts.get(normalized)?.name?.trim() || s.importedPeople.get(normalized)?.trim() || normalized.split("@")[0];
    return rosterIdentityFromName(name, profile.gradeLevel);
  },
  async hasRosterRow(email) {
    return store().roster.has(email.trim().toLowerCase());
  },
  async listPendingStaff() {
    return [...store().accounts.values()].filter((a) => a.role === "staff" && a.status === "pending")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async setAccountStatus({ email, status, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    const existing = s.accounts.get(normalized);
    if (!existing) throw new Error("No account found for that email.");
    if (existing.status === status) return; // no-op, nothing to log
    s.accounts.set(normalized, { ...existing, status, updatedAt: new Date().toISOString() });
    const verb = status === "active" ? (existing.status === "pending" ? "approved" : "restored") : status === "deactivated" ? "deactivated" : "deleted";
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
    s.calendarTokens = s.calendarTokens.filter((t) => t.email !== normalized);
    s.studentMessages = s.studentMessages.filter((message) => message.studentEmail !== normalized);
    s.notifications = s.notifications.filter((n) => n.studentEmail !== normalized);
    s.hours = s.hours.filter((entry) => entry.studentEmail !== normalized);
    s.hoursRequests = s.hoursRequests.filter((request) => request.studentEmail !== normalized);
    s.signups = s.signups.filter((signup) => signup.studentEmail !== normalized);
    s.studentProfiles.delete(normalized);
    s.importedPeople.delete(normalized);
    deleteRosterRow(s, normalized);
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
    for (const n of s.notifications) if (n.studentEmail === from) n.studentEmail = to;
    log(s, actor, "account.email_change", "account", to, `Email changed from ${from} to ${to}`);
  },

  async listStudents(): Promise<StudentSummary[]> {
    const s = store();
    // A freshly registered student with no signups or hours yet still has a
    // profile — without this they'd be invisible to the ASB advisor until their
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
          totalHours: earnedEntries(s.hours.filter((h) => h.studentEmail === email && !h.voidedAt), Date.now())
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
    if (!s.roster.has(normalized)) throw new DataRejection(422, ROSTER_MISSING_MESSAGE); // students_email_roster_fkey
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
    if (!s.roster.has(normalized)) throw new DataRejection(422, ROSTER_MISSING_MESSAGE); // students_email_roster_fkey
    const existing = s.studentProfiles.get(normalized);
    s.studentProfiles.set(normalized, {
      email: normalized, gradeLevel,
      studentId: existing?.studentId ?? null, asbPeriod: existing?.asbPeriod ?? null,
      officerScope: existing?.officerScope ?? "none", officerRole: existing?.officerRole ?? null,
    });
    log(s, actor, "student.grade", "student", normalized,
      `${name}: ${gradeLevel ? `grade ${gradeLevel}` : "grade cleared"}`);
  },
};
