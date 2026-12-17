import type { Signup } from "../../types";
import type { DataAPI } from "../api";
import { DataRejection } from "../errors";
import { NotFoundError, assertAttendanceAllowed, assertCanReflect, cleanReflection, assertSlipForSignup, assertCanCancel, assertSignupOpen, assertSwapSeat, assertSwapTargetOpen, assertEligible, decideSlot, findOverlap, gzRejection, overlapRejection } from "../core";
import { id, store, log, reslot } from "./store";
import { pushNotification } from "./notifications";
import { assertRostered, resolve, resolveStudentName } from "./helpers";
import { slipOnFileFor } from "./slips";

export const signupsDb: Pick<DataAPI, "signUp" | "cancelSignup" | "listSignups" | "listSignupsForOpportunities" | "listSignupsForStudent" | "setAttendance" | "clearCheckinDevice" | "setAttendanceMany" | "setReflection"> = {
  async signUp({ opportunityId, studentEmail, requestId, fromSignupId }) {
    const s = store();
    // Always the name on file, never one the caller sent (sync on purpose).
    const studentName = resolveStudentName(s, studentEmail);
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
    assertSignupOpen(opp);
    // Permission slip (#178): same refusal as the 0043 trigger. Sync on purpose, like the checks around it.
    assertSlipForSignup(s.events.find((e) => e.id === opp.eventId)?.requiresSlip, slipOnFileFor(s, studentEmail));

    if (fromSignupId) {
      assertSwapTargetOpen(opp);
      const source = s.signups.find((x) => x.id === fromSignupId);
      if (!source || source.state !== "active" || source.studentEmail.toLowerCase() !== studentEmail.toLowerCase()) {
        throw gzRejection("GZ014");
      }
      const old = s.opportunities.find((o) => o.id === source.opportunityId);
      if (!old || !old.eventId || old.eventId !== opp.eventId || old.id === opp.id) {
        throw gzRejection("GZ015");
      }
      assertCanCancel({ asStaff: false, attended: source.attended, startsAt: old.startsAt, now: Date.now() });
      assertEligible(s.roster.get(studentEmail.toLowerCase())?.gradeLevel, opp.eligibleGrades);
      assertSwapSeat(s.confirmedCounts.get(opportunityId) ?? 0, opp.capacity);
      const other = s.signups.filter((x) => x.id !== source.id && x.studentEmail === studentEmail && x.state === "active");
      if (other.some((x) => x.opportunityId === opportunityId)) throw gzRejection("GZ003");
      const clash = findOverlap(opp, other.flatMap((x) => s.opportunities.filter((o) => o.id === x.opportunityId)));
      if (clash) throw overlapRejection(clash);
      assertRostered(s, studentEmail);
      const moved: Signup = { id: id(s, "su"), opportunityId, studentEmail, studentName, state: "active", attended: null,
        createdAt: new Date().toISOString(), slot: "confirmed", seq: s.signupSeq++, clientRequestId: requestId };
      source.state = "cancelled_self";
      source.cancelledAt = new Date().toISOString();
      source.stateChangedBy = studentEmail;
      source.stateReason = "moved to another time";
      s.signups.push(moved);
      reslot(s, opportunityId);
      for (const head of reslot(s, old.id)) pushNotification(s, head.studentEmail, "promoted", `A spot opened up. You are confirmed for ${old.title}.`);
      log(s, studentEmail, "signup.move", "signup", moved.id, `${studentName} moved from ${old.title} to ${opp.title}`);
      return resolve(s, opportunityId).find((x) => x.id === moved.id)!;
    }

    const mine = s.signups.filter((x) => x.studentEmail === studentEmail && x.state === "active");
    // Like signup_atomic step 5: a repeat (double-tap) replays the existing row.
    const existing = (requestId ? s.signups.find((x) => x.clientRequestId === requestId) : undefined)
      ?? mine.find((x) => x.opportunityId === opportunityId);
    if (existing) return resolve(s, opportunityId).find((x) => x.id === existing.id)!;
    const clash = findOverlap(
      opp,
      mine.flatMap((x) => s.opportunities.filter((o) => o.id === x.opportunityId)),
    );
    if (clash) throw overlapRejection(clash);
    assertRostered(s, studentEmail);
    const su: Signup = {
      id: id(s, "su"), opportunityId, studentEmail, studentName,
      state: "active", attended: null,
      createdAt: new Date().toISOString(),
      slot: decideSlot(s.confirmedCounts.get(opportunityId) ?? 0, opp.capacity),
      seq: s.signupSeq++, clientRequestId: requestId,
    };
    s.signups.push(su);
    reslot(s, opportunityId);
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
    const opp = s.opportunities.find((o) => o.id === su.opportunityId);
    if (!opp) throw new NotFoundError(`opportunity ${su.opportunityId} not found`);
    assertCanCancel({ asStaff: !!asAdmin, attended: su.attended, startsAt: opp.startsAt, now: Date.now() });
    su.state = asAdmin ? "removed_admin" : "cancelled_self";
    su.stateChangedBy = actor;
    su.cancelledAt = new Date().toISOString();
    su.stateReason = reason ?? null;
    // Promotes the waitlist head, once; cancel_signup notifies them in the same step (0045_notifications.sql).
    for (const head of reslot(s, su.opportunityId)) {
      pushNotification(s, head.studentEmail, "promoted", `A spot opened up. You are confirmed for ${opp.title}.`);
    }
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
  async listSignupsForOpportunities(opportunityIds) {
    const s = store();
    return [...new Set(opportunityIds)].flatMap((oppId) => resolve(s, oppId));
  },
  async listSignupsForStudent(studentEmail) {
    const s = store();
    const mine = s.signups.filter((x) => x.studentEmail === studentEmail && x.state === "active");
    return mine.map((x) => ({
      ...resolve(s, x.opportunityId).find((r) => r.id === x.id)!,
      opportunity: s.opportunities.find((o) => o.id === x.opportunityId)!,
    }));
  },
  async clearCheckinDevice({ signupId, actor, reason }) {
    const s = store();
    const su = s.signups.find((x) => x.id === signupId);
    if (!su) throw new NotFoundError(`signup ${signupId} not found`);
    su.checkinDevice = null;
    log(s, actor, "signup.checkin_device_clear", "signup", signupId,
      `${su.studentName} phone cleared: ${reason.trim() || "no reason given"}`);
  },
  async setAttendance({ signupId, attended, actor, deviceId }) {
    const s = store();
    const su = s.signups.find((x) => x.id === signupId);
    if (!su) throw new NotFoundError(`signup ${signupId} not found`);
    // One check-in per phone (#186), same rule as check_in_atomic (0052). Staff pass no deviceId and skip it.
    if (deviceId && attended === true && s.signups.some((x) => x.id !== signupId && x.opportunityId === su.opportunityId && x.checkinDevice === deviceId)) {
      throw gzRejection("GZ013");
    }
    // A waitlisted student never worked the shift, so awarding hours is always
    // a mistake. signups-view.tsx already disables the checkbox, but the action
    // is callable directly — the guard has to be here too. Un-ticking stays
    // allowed at any slot so a past mis-award can still be undone.
    const slot = resolve(s, su.opportunityId).find((x) => x.id === signupId)?.slot;
    assertAttendanceAllowed({ attended: attended === true, slot });
    // Absent on a waitlisted signup has nothing to record (same no-op as set_attendance_bulk).
    if (attended === false && slot === "waitlist") return;
    const unchanged = su.attended === attended;
    su.attended = attended; // true present, false absent, null cleared
    if (deviceId && attended === true && !su.checkinDevice) su.checkinDevice = deviceId;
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
    const existing = s.hours.find((h) => h.signupId === signupId && !h.voidedAt);
    // Re-marking the same state with the ledger already matching changes nothing: no audit line,
    // like set_attendance_bulk skipping unchanged rows.
    if (unchanged && (attended === true) === !!existing) return;
    if (attended === true && !existing && opp) {
      s.hours.push({
        id: id(s, "hr"), studentEmail: su.studentEmail, studentName: su.studentName,
        signupId, opportunityId: opp.id, opportunityTitle: opp.title,
        hours: total, source: "attendance", createdBy: actor,
        // The note carries the split onto /me as well, but only when there is
        // a bonus to explain — a plain shift stays visually plain.
        note: bonus > 0 ? `${base}h base + ${bonus}h bonus` : null,
        createdAt: new Date().toISOString(),
      });
    } else if (attended !== true && existing) {
      s.hours = s.hours.filter((h) => h.signupId !== signupId);
    }
    log(s, actor, "signup.attendance", "signup", signupId,
      `${su.studentName}: ${attended === true
        ? `attended (+${total}h — ${base}h base + ${bonus}h bonus)`
        : attended === false ? "marked absent" : "attendance cleared"}`);
  },
  async setReflection({ signupId, studentEmail, text }) {
    const s = store();
    const su = s.signups.find((x) => x.id === signupId);
    if (!su || su.studentEmail.toLowerCase() !== studentEmail.toLowerCase()) throw new NotFoundError(`signup ${signupId} not found`);
    const opp = s.opportunities.find((o) => o.id === su.opportunityId);
    if (!opp) throw new NotFoundError(`opportunity ${su.opportunityId} not found`);
    assertCanReflect({
      state: su.state, attended: su.attended, endsAt: opp.endsAt, now: Date.now(),
      hasLiveCredit: s.hours.some((h) => h.signupId === signupId && !h.voidedAt),
    });
    const clean = cleanReflection(text);
    su.reflection = clean;
    su.reflectedAt = clean ? new Date().toISOString() : null;
    return { reflection: su.reflection, reflectedAt: su.reflectedAt };
  },
  async setAttendanceMany({ marks, actor }) {
    // Synchronous per mark; a single store turn, so no other request can
    // interleave inside the bulk.
    let applied = 0;
    for (const m of marks) {
      try { await signupsDb.setAttendance({ ...m, actor }); } catch (failure) { return { applied, failure }; }
      applied++;
    }
    return { applied };
  },
};
