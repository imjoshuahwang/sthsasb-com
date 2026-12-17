import type { Signup } from "../../types";
import type { DataAPI } from "../api";
import { NotFoundError, assertSlipForSignup, decideSlot, gzRejection } from "../core";
import { ROSTER_SEARCH_LIMIT, assertRoomForWalkIn, rosterSearchTerm } from "../core/walkins";
import { rosterIdentity } from "../core/roster";
import { id, store, log, reslot } from "./store";
import { assertRostered, resolve, resolveStudentName } from "./helpers";
import { slipOnFileFor } from "./slips";
import { signupsDb } from "./signups";

export const walkinsDb: Pick<DataAPI, "searchRoster" | "addWalkIn"> = {
  async searchRoster(query, limit = ROSTER_SEARCH_LIMIT) {
    const term = rosterSearchTerm(query);
    if (!term) return [];
    return [...store().roster.values()]
      .filter((r) => r.active)
      .map((r) => ({ r, name: rosterIdentity(r).fullName }))
      .filter(({ r, name }) => [name, r.firstName, r.lastName, r.studentId, r.email].some((f) => f.toLowerCase().includes(term)))
      .sort((a, b) => a.r.lastName.localeCompare(b.r.lastName) || a.r.firstName.localeCompare(b.r.firstName))
      .slice(0, Math.min(Math.max(limit, 1), ROSTER_SEARCH_LIMIT))
      .map(({ r, name }) => ({ email: r.email, studentId: r.studentId, name, gradeLevel: r.gradeLevel }));
  },

  async addWalkIn({ opportunityId, studentEmail, actor }) {
    const s = store();
    const email = studentEmail.trim().toLowerCase();
    const opp = s.opportunities.find((o) => o.id === opportunityId);
    if (!opp) throw new NotFoundError(`opportunity ${opportunityId} not found`);
    let signup = resolve(s, opportunityId).find((x) => x.studentEmail === email);
    const created = !signup;
    if (!signup) {
      // Mirrors signup_atomic with the staff flag: no open-window or overlap
      // gate, but roster, slip and capacity still apply. Synchronous on purpose.
      assertRostered(s, email);
      assertSlipForSignup(s.events.find((e) => e.id === opp.eventId)?.requiresSlip, slipOnFileFor(s, email));
      assertRoomForWalkIn(s.confirmedCounts.get(opportunityId) ?? 0, opp.capacity);
      const studentName = resolveStudentName(s, email);
      const su: Signup = {
        id: id(s, "su"), opportunityId, studentEmail: email, studentName,
        state: "active", attended: null,
        createdAt: new Date().toISOString(),
        slot: decideSlot(s.confirmedCounts.get(opportunityId) ?? 0, opp.capacity),
        seq: s.signupSeq++,
      };
      s.signups.push(su);
      reslot(s, opportunityId);
      log(s, actor, "signup.create", "signup", su.id, `${studentName} walked in (confirmed)`);
      signup = resolve(s, opportunityId).find((x) => x.id === su.id)!;
    }
    // set_attendance_bulk refuses a waitlisted signup with GZ005; mirror it, not the older prose guard.
    if (signup.slot === "waitlist") throw gzRejection("GZ005");
    await signupsDb.setAttendance({ signupId: signup.id, attended: true, actor });
    return { signup: { ...signup, attended: true }, created };
  },
};
