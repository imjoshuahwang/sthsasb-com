import type { DataAPI } from "../api";
import { rosterIdentity, rosterIdentityFromName } from "../core/roster";
import type { AccountStatus, OfficerRole, OfficerScope, StudentSummary } from "../../types";
import { writeError } from "../errors";
import { toGradeLevel } from "../../students";
import { AccountRow, StudentProfileRow, accountFromRow } from "./rows";
import { resetCodeNoStudent, resetCodeRejected } from "../errors";
import { client, loadAccountStatusRows, logAudit, touchStudent, fetchAllRows } from "./helpers";

const toBytea = (b: Uint8Array) => `\\x${[...b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;

export const accountsDb: Pick<
  DataAPI,
  "getAccount" | "bumpSessionGeneration" | "createAccount" | "issueResetCode" | "redeemResetCode" | "setAccountPassword" | "setAccountStatus" | "matchRoster" | "rosterIdentity" | "hasRosterRow" | "listPendingStaff" | "permanentlyDeleteStudent" | "setAccountName" | "renameStudentEmail" | "listStudents" | "getStudentProfile" | "setStudentProfile" | "setStudentGrade"
> = {
  async getAccount(email) {
    const sb = client();
    const { data, error } = await sb.from("accounts").select("*").eq("email", email.trim().toLowerCase()).maybeSingle();
    if (error) throw new Error(`accounts select failed: ${error.message}`);
    return data ? accountFromRow(data as AccountRow) : null;
  },

  async bumpSessionGeneration(email) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data, error: readError } = await sb.from("accounts").select("session_generation").eq("email", normalized).maybeSingle();
    if (readError) throw new Error(`accounts select failed: ${readError.message}`);
    if (!data) return;
    const next = ((data as { session_generation: number | null }).session_generation ?? 1) + 1;
    const { error } = await sb.from("accounts").update({ session_generation: next, updated_at: new Date().toISOString() }).eq("email", normalized);
    if (error) throw new Error(`accounts update failed: ${error.message}`);
  },
  async createAccount({ email, name, passwordHash, role }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data, error } = await sb.from("accounts")
      .insert({ email: normalized, name, password_hash: passwordHash, role, status: role === "staff" ? "pending" : "active" })
      .select().single();
    if (error) {
      if (error.code === "23505") throw new Error("An account with that email already exists.");
      throw new Error(`accounts insert failed: ${error.message}`);
    }
    const account = accountFromRow(data as AccountRow);
    await touchStudent(sb, normalized, name);
    await logAudit(sb, normalized, "account.create", "account", normalized, `Account created: ${name}`);
    return account;
  },

  async issueResetCode({ email, codeHash, actor }) {
    const { data, error } = await client().rpc("issue_reset_code", {
      p_email: email.trim().toLowerCase(), p_code_hash: toBytea(codeHash), p_actor: actor,
    });
    if (error) {
      if (error.code === "GZ009") throw resetCodeNoStudent();
      throw new Error(`reset code issue failed: ${error.message}`);
    }
    return { expiresAt: new Date(data as string).toISOString() };
  },
  // The RPC answers false (not an exception) so the wrong-attempt counter commits.
  async redeemResetCode({ email, codeHash, passwordHash }) {
    const { data, error } = await client().rpc("redeem_reset_code", {
      p_email: email.trim().toLowerCase(), p_code_hash: toBytea(codeHash), p_new_password_hash: passwordHash,
    });
    if (error) throw new Error(`reset code redeem failed: ${error.message}`);
    if (data !== true) throw resetCodeRejected();
  },
  async setAccountPassword({ email, passwordHash, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data: current, error: selectError } = await sb.from("accounts")
      .select("name, session_generation").eq("email", normalized).maybeSingle();
    if (selectError) throw new Error(`accounts select failed: ${selectError.message}`);
    if (!current) throw new Error("No account found for that email.");
    const nextGeneration = ((current as { session_generation: number | null }).session_generation ?? 1) + 1;
    const { error } = await sb.from("accounts")
      .update({ password_hash: passwordHash, session_generation: nextGeneration, updated_at: new Date().toISOString() })
      .eq("email", normalized);
    if (error) throw new Error(`accounts update failed: ${error.message}`);
    await logAudit(sb, actor, "account.password_reset", "account", normalized, `Password reset for ${(current as { name: string }).name}`);
  },

  // Pre-account roster IDs live in public.roster (no accounts FK, since
  // students.email references accounts.email and so cannot exist before
  // registration). Existing students' profile IDs also count, mirroring mock.
  async matchRoster({ email, studentId }) {
    const id = studentId.trim();
    if (!id) return false;
    const normalized = email.trim().toLowerCase();
    const sb = client();
    const fromRoster = await sb.from("roster").select("student_id").eq("email", normalized).eq("student_id", id).maybeSingle();
    if (fromRoster.error) throw new Error(`roster select failed: ${fromRoster.error.message}`);
    if (fromRoster.data) return true;
    const fromStudents = await sb.from("students").select("student_id").eq("email", normalized).eq("student_id", id).maybeSingle();
    if (fromStudents.error) throw new Error(`students select failed: ${fromStudents.error.message}`);
    if (fromStudents.data) return true;
    return false;
  },

  async rosterIdentity({ email, studentId }) {
    const id = studentId.trim();
    if (!id) return null;
    const normalized = email.trim().toLowerCase();
    const sb = client();
    const { data, error } = await sb.from("roster").select("first_name,last_name,preferred_name,grade_level")
      .eq("email", normalized).eq("student_id", id).maybeSingle();
    if (error) throw new Error(`roster select failed: ${error.message}`);
    if (data) return rosterIdentity({ firstName: data.first_name, lastName: data.last_name, preferredName: data.preferred_name, gradeLevel: data.grade_level });
    // Same set matchRoster accepts: an existing student row with this ID.
    const fromStudents = await sb.from("students").select("name,grade_level").eq("email", normalized).eq("student_id", id).maybeSingle();
    if (fromStudents.error) throw new Error(`students select failed: ${fromStudents.error.message}`);
    if (!fromStudents.data) return null;
    const row = fromStudents.data as { name: string | null; grade_level: number | null };
    return rosterIdentityFromName(row.name?.trim() || normalized.split("@")[0], row.grade_level ?? null);
  },

  async hasRosterRow(email) {
    const { data, error } = await client().from("roster").select("email").eq("email", email.trim().toLowerCase()).maybeSingle();
    if (error) throw new Error(`roster select failed: ${error.message}`);
    return !!data;
  },

  async listPendingStaff() {
    const { data, error } = await client().from("accounts").select("*")
      .eq("role", "staff").eq("status", "pending").order("created_at", { ascending: true });
    if (error) throw new Error(`accounts select failed: ${error.message}`);
    return (data as AccountRow[]).map(accountFromRow);
  },

  async setAccountStatus({ email, status, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data: before, error: readError } = await sb.from("accounts")
      .select("name, status").eq("email", normalized).maybeSingle();
    if (readError) throw new Error(`accounts select failed: ${readError.message}`);
    if (!before) throw new Error("No account found for that email.");
    const prevStatus = (before as { status: AccountStatus | null }).status ?? "active";
    if (prevStatus === status) return; // no-op, nothing to log
    const { error } = await sb.from("accounts")
      .update({ status, updated_at: new Date().toISOString() }).eq("email", normalized);
    if (error) throw new Error(`accounts update failed: ${error.message}`);
    const verb = status === "active" ? (prevStatus === "pending" ? "approved" : "restored") : status === "deactivated" ? "deactivated" : "deleted";
    await logAudit(sb, actor, "account.status", "account", normalized,
      `${(before as { name: string }).name} ${verb} (was ${prevStatus})`);
  },

  async permanentlyDeleteStudent({ email, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { error } = await sb.rpc("permanently_delete_student", {
      p_email: normalized,
      p_actor: actor,
    });
    if (error) throw new Error(`student deletion failed: ${error.message}`);
  },

  async setAccountName({ email, name, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const trimmed = name.trim();
    // Works even for a roster-only person with no login account yet — this
    // is also the fix for a typo'd import, not just a registered account.
    const { data: before, error: readError } = await sb.from("accounts")
      .select("name").eq("email", normalized).maybeSingle();
    if (readError) throw new Error(`accounts select failed: ${readError.message}`);
    if (before) {
      const { error } = await sb.from("accounts")
        .update({ name: trimmed, updated_at: new Date().toISOString() }).eq("email", normalized);
      if (error) throw new Error(`accounts update failed: ${error.message}`);
    }
    await touchStudent(sb, normalized, trimmed);
    await logAudit(sb, actor, "account.rename", "account", normalized,
      `Renamed to ${trimmed}${before ? ` (was ${(before as { name: string }).name})` : ""}`);
  },

  async renameStudentEmail({ oldEmail, newEmail, actor }) {
    const sb = client();
    const from = oldEmail.trim().toLowerCase();
    const to = newEmail.trim().toLowerCase();
    if (from === to) return;
    const { data: existing, error: existingError } = await sb.from("accounts")
      .select("email").eq("email", from).maybeSingle();
    if (existingError) throw new Error(`accounts select failed: ${existingError.message}`);
    if (!existing) throw new Error("No account found for that email.");
    const { data: taken, error: takenError } = await sb.from("accounts")
      .select("email").eq("email", to).maybeSingle();
    if (takenError) throw new Error(`accounts select failed: ${takenError.message}`);
    if (taken) throw new Error("An account with that email already exists.");

    const { error: accountsError } = await sb.from("accounts")
      .update({ email: to, updated_at: new Date().toISOString() }).eq("email", from);
    if (accountsError) throw new Error(`accounts update failed: ${accountsError.message}`);
    const { error: studentsError } = await sb.from("students").update({ email: to }).eq("email", from);
    if (studentsError) throw new Error(`students update failed: ${studentsError.message}`);
    const { error: signupsError } = await sb.from("signups").update({ student_email: to }).eq("student_email", from);
    if (signupsError) throw new Error(`signups update failed: ${signupsError.message}`);
    const { error: hoursError } = await sb.from("hours_entries").update({ student_email: to }).eq("student_email", from);
    if (hoursError) throw new Error(`hours_entries update failed: ${hoursError.message}`);
    const { error: requestsError } = await sb.from("hours_requests").update({ student_email: to }).eq("student_email", from);
    if (requestsError) throw new Error(`hours_requests update failed: ${requestsError.message}`);
    const { error: messagesError } = await sb.from("student_messages").update({ student_email: to }).eq("student_email", from);
    if (messagesError) throw new Error(`student_messages update failed: ${messagesError.message}`);
    const { error: notificationsError } = await sb.from("notifications").update({ student_email: to }).eq("student_email", from);
    if (notificationsError) throw new Error(`notifications update failed: ${notificationsError.message}`);

    await logAudit(sb, actor, "account.email_change", "account", to, `Email changed from ${from} to ${to}`);
  },

  async listStudents(): Promise<StudentSummary[]> {
    const sb = client();
    // Totals come from v_student_totals (voided and not-yet-earned rows are
    // excluded in SQL), so no signups/hours_entries row is ever paged here.
    const [totalRows, studentRows, accountRows] = await Promise.all([
      fetchAllRows<{ student_email: string; student_name: string | null; total_hours: string | number | null }>(
        "v_student_totals list failed",
        (from, to) => sb.from("v_student_totals").select("student_email, student_name, total_hours")
          .order("student_email", { ascending: true }).range(from, to),
      ),
      fetchAllRows<StudentProfileRow>(
        "students list failed",
        (from, to) => sb.from("students")
          .select("email, name, grade_level, student_id, asb_period, officer_scope, officer_role")
          .order("email", { ascending: true }).range(from, to),
      ),
      loadAccountStatusRows(sb),
    ]);
    const statuses = new Map<string, AccountStatus>();
    for (const r of accountRows) statuses.set(r.email, r.status ?? "active");
    const known = new Map<string, string>();
    const totals = new Map<string, number>();
    for (const r of totalRows) {
      if (r.student_name) known.set(r.student_email, r.student_name);
      totals.set(r.student_email, Number(r.total_hours ?? 0));
    }
    // A freshly registered student with no signups/hours yet is still known
    // via their students row (touchStudent runs at registration) — without
    // this they'd be invisible until their first shift.
    // The roster directory is the authoritative person record. Historical
    // imported hours may have used an email in student_name; do not let that
    // leak onto the public leaderboard when the roster has a real name.
    for (const r of studentRows) {
      const profile = r;
      known.set(profile.email, profile.name?.trim() || known.get(profile.email) || profile.email);
    }
    const profiles = new Map<string, StudentProfileRow>();
    for (const r of studentRows) profiles.set(r.email, r);
    return [...known.entries()]
      .map(([email, name]) => {
        const row = profiles.get(email);
        return {
          email, name,
          totalHours: totals.get(email) ?? 0,
          gradeLevel: row ? toGradeLevel(row.grade_level) : null,
          studentId: row?.student_id ?? null,
          asbPeriod: row?.asb_period ?? null,
          officerScope: (row?.officer_scope as OfficerScope | undefined) ?? "none",
          officerRole: (row?.officer_role as OfficerRole | null | undefined) ?? null,
          accountStatus: (statuses.get(email) ?? "none") as StudentSummary["accountStatus"],
        };
      })
      .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name));
  },

  async getStudentProfile(email) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const { data, error } = await sb
      .from("students")
      .select("email, grade_level, student_id, asb_period, officer_scope, officer_role")
      .eq("email", normalized).maybeSingle();
    if (error) throw new Error(`students select failed: ${error.message}`);
    if (!data) return null;
    const row = data as StudentProfileRow;
    return {
      email: row.email, gradeLevel: toGradeLevel(row.grade_level), studentId: row.student_id ?? null,
      asbPeriod: row.asb_period ?? null, officerScope: (row.officer_scope as OfficerScope) ?? "none",
      officerRole: (row.officer_role as OfficerRole | null) ?? null,
    };
  },

  async setStudentProfile({ email, name, gradeLevel, studentId, asbPeriod, officerScope, officerRole, actor }) {
    const sb = client();
    const normalized = email.trim().toLowerCase();
    const resolvedRole = officerScope === "none" ? null : officerRole;
    const { error } = await sb.from("students").upsert({
      email: normalized, name, grade_level: gradeLevel, student_id: studentId,
      asb_period: asbPeriod, officer_scope: officerScope, officer_role: resolvedRole,
    }, { onConflict: "email" });
    if (error) throw writeError("students profile upsert", error);
    const officerNote = officerScope === "none" ? "" : ` · ${officerScope === "class" ? "class" : "exec board"} ${resolvedRole}`;
    await logAudit(sb, actor, "student.profile", "student", normalized,
      `${name}: grade ${gradeLevel ?? "—"}, ID ${studentId ?? "—"}, ${asbPeriod ?? "no period on file"}${officerNote}`);
  },

  async setStudentGrade({ email, name, gradeLevel, actor }) {
    const sb = client();
    const { error } = await sb
      .from("students")
      .upsert({ email, name, grade_level: gradeLevel }, { onConflict: "email" });
    if (error) throw writeError("students grade upsert", error);
    await logAudit(sb, actor, "student.grade", "student", email,
      `${name}: ${gradeLevel ? `grade ${gradeLevel}` : "grade cleared"}`);
  },
};
