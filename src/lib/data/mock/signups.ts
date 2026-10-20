import type { Signup } from "../../types";
import type { DataAPI } from "../index";
import { DataRejection } from "../errors";
import { NotFoundError } from "../core";
import { id, store, log } from "./store";
import { resolve } from "./helpers";

export const signupsDb: Pick<DataAPI, "signUp" | "cancelSignup" | "listSignups" | "listSignupsForStudent" | "getSignup" | "setAttendance"> = {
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
};
