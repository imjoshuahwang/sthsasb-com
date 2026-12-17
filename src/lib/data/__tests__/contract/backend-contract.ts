// Backend-agnostic contract for DataAPI. Uses ONLY the public interface and
// builds its own fixtures, so a Supabase-backed run can reuse it unchanged.
import { beforeEach, describe, expect, it } from "vitest";
import type { DataAPI } from "../../index";
import { schoolDateOf } from "../../../opportunities/schedule";
import { describeSignupRulesContract, describeWriteContract } from "./backend-contract-writes";

let seq = 0;
export const uniq = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;
export const email = (p: string) => `${uniq(p)}@example.test`;
const HOUR = 3600_000;

function shift(over: Record<string, unknown> = {}) {
  const start = Date.now() + 48 * HOUR;
  return {
    title: uniq("Shift "), description: "contract", location: "Gym", category: "",
    startsAt: new Date(start).toISOString(), endsAt: new Date(start + 2 * HOUR).toISOString(),
    capacity: 2, hoursValue: 2, color: "#336699", status: "open" as const,
    createdBy: "contract@example.test",
    ...over,
  };
}

export function describeBackendContract(name: string, makeBackend: () => DataAPI | Promise<DataAPI>) {
  describe(`DataAPI contract: ${name}`, () => {
    let api: DataAPI;
    beforeEach(async () => {
      api = await makeBackend();
    });

    describeWriteContract(() => api);
    describeSignupRulesContract(() => api);

    const student = (p = "stu") => ({ email: email(p), name: uniq("Name ") });
    // Hours writes need a roster row (0030 FK; adjust_hours_bulk raises GZ009 without one); createAccount adds it.
    const rostered = async () => {
      const s = student();
      await api.createAccount({ email: s.email, name: s.name, passwordHash: "h", role: "student" });
      return s;
    };

    describe("school calendar", () => {
      const sampled: [string, string | null][] = [
        ["2026-08-06", "regular"], ["2026-08-11", "odd"], ["2026-09-07", "no_school"], ["2026-09-08", "odd"],
        ["2026-11-11", "no_school"], ["2026-12-16", "minimum"], ["2027-01-20", "even"], ["2027-04-30", "no_school"],
        ["2027-06-03", "minimum"], ["2026-08-08", null],
      ];
      it("getSchoolDay agrees with the seed for 10 sampled dates", async () => {
        for (const [day, type] of sampled) expect((await api.getSchoolDay(day))?.dayType ?? null).toBe(type);
        const june = await api.listSchoolDays("2027-06-01", "2027-06-03");
        expect(june.map((d) => d.dayType)).toEqual(["minimum", "minimum", "minimum"]);
      });

      it("setSchoolDay stores a staff edit and rejects a bad day type", async () => {
        const saved = await api.setSchoolDay({ day: "2031-03-04", dayType: "minimum", note: "contract", actor: "contract@example.test" });
        expect(saved).toMatchObject({ day: "2031-03-04", schoolYear: "2030-31", dayType: "minimum", source: "staff" });
        expect((await api.getSchoolDay("2031-03-04"))?.note).toBe("contract");
        await expect(api.setSchoolDay({ day: "2031-03-05", dayType: "bogus" as never, actor: "contract@example.test" })).rejects.toThrow();
      });

      it("settings round-trip and reject a bad hours_goal", async () => {
        expect((await api.getSettings()).school_year).toBe("2026-27");
        await api.setSetting({ key: "hours_goal", value: 30, actor: "contract@example.test" });
        expect((await api.getSettings()).hours_goal).toBe(30);
        await expect(api.setSetting({ key: "hours_goal", value: 0, actor: "contract@example.test" })).rejects.toThrow();
      });

      it("grade_bands round-trip and reject bands that do not ascend", async () => {
        const bands = [{ min_hours: 4, letter: "C" }, { min_hours: 8, letter: "A" }];
        await api.setSetting({ key: "grade_bands", value: bands, actor: "contract@example.test" });
        expect((await api.getSettings()).grade_bands).toEqual(bands);
        await expect(api.setSetting({ key: "grade_bands", value: [bands[1], bands[0]], actor: "contract@example.test" })).rejects.toThrow(/ascend/i);
      });

      it("grading_periods round-trip and reject periods that do not close in date order", async () => {
        const periods = [{ name: "S1", closes_on: "2026-12-18", target_hours: 12 }, { name: "S2", closes_on: "2027-06-03", target_hours: 13 }];
        await api.setSetting({ key: "grading_periods", value: periods, actor: "contract@example.test" });
        expect((await api.getSettings()).grading_periods).toEqual(periods);
        await expect(api.setSetting({ key: "grading_periods", value: [periods[1], periods[0]], actor: "contract@example.test" })).rejects.toThrow();
        await expect(api.setSetting({ key: "grading_periods", value: [{ ...periods[0], target_hours: 0 }], actor: "contract@example.test" })).rejects.toThrow();
      });
    });

    describe("accounts", () => {
      it("createAccount then getAccount round-trips, and duplicates are rejected", async () => {
        const e = email("acct");
        const a = await api.createAccount({ email: e, name: "Ann", passwordHash: "h", role: "student" });
        expect(a.email).toBe(e);
        expect(a.status).toBe("active");
        expect((await api.getAccount(e))?.name).toBe("Ann");
        expect(await api.getAccount(email("nobody"))).toBeNull();
        await expect(api.createAccount({ email: e, name: "Dup", passwordHash: "h", role: "student" })).rejects.toThrow();
      });

      it("setAccountStatus deactivates and can restore", async () => {
        const e = email("acct");
        await api.createAccount({ email: e, name: "Ann", passwordHash: "h", role: "student" });
        await api.setAccountStatus({ email: e, status: "deactivated", actor: "admin" });
        expect((await api.getAccount(e))?.status).toBe("deactivated");
        await api.setAccountStatus({ email: e, status: "active", actor: "admin" });
        expect((await api.getAccount(e))?.status).toBe("active");
      });
    });

    describe("opportunities", () => {
      it("inherits a series note and lets one shift override it", async () => {
        const start = Date.now() + 48 * HOUR;
        const dates = [schoolDateOf(new Date(start)), schoolDateOf(new Date(start + 24 * HOUR))];
        const plan = await api.createEventPlan({
          event: { name: uniq("Details event "), welcomeMessage: "", category: "", defaultLocation: "Gym", color: "#336699", createdBy: "admin" },
          series: {
            template: { title: "Setup", description: "", details: "Bring gloves.", location: "Gym", startTime: "15:00", durationMinutes: 60, capacity: 2, hoursValue: 1, bonusHours: 0 },
            schedule: { kind: "dates", dates },
          },
          status: "open", actor: "admin",
        });
        expect(plan.shifts.map((o) => o.details)).toEqual(["Bring gloves.", "Bring gloves."]);
        const first = plan.shifts[0];
        await api.updateSeries({ seriesId: first.seriesId!, opportunityId: first.id, scope: "occurrence", template: { details: "Meet at the gate." }, actor: "admin" });
        expect((await api.getOpportunity(first.id))?.details).toBe("Meet at the gate.");
        expect((await api.getOpportunity(plan.shifts[1].id))?.details).toBe("Bring gloves.");
      });
      it("keeps shift details through signup reads and refuses notes over 500 characters", async () => {
        const o = await api.createOpportunity(shift({ details: "Bring gloves. Meet at the gym." }));
        const s = await rostered();
        await api.signUp({ opportunityId: o.id, studentEmail: s.email });
        expect((await api.listSignupsForStudent(s.email))[0].opportunity.details).toBe("Bring gloves. Meet at the gym.");
        expect((await api.updateOpportunity(o.id, { details: "Wear closed-toe shoes." }, "admin")).details).toBe("Wear closed-toe shoes.");
        await expect(api.updateOpportunity(o.id, { details: "x".repeat(501) }, "admin")).rejects.toThrow();
        expect((await api.getOpportunity(o.id))?.details).toBe("Wear closed-toe shoes.");
      });
      it("create, get, update, list (hidden vs visible), delete", async () => {
        const o = await api.createOpportunity(shift({ capacity: 3 }));
        expect(o.eventId).toBeTruthy();
        expect(o.bonusHours).toBe(0);
        const got = await api.getOpportunity(o.id);
        expect(got).toMatchObject({ id: o.id, capacity: 3, confirmedCount: 0, waitlistCount: 0, spotsLeft: 3 });

        const upd = await api.updateOpportunity(o.id, { title: "Renamed", capacity: 5 }, "admin");
        expect(upd.title).toBe("Renamed");
        expect((await api.getOpportunity(o.id))?.spotsLeft).toBe(5);

        const draft = await api.createOpportunity(shift({ status: "draft" }));
        const visible = (await api.listOpportunities()).map((x) => x.id);
        expect(visible).toContain(o.id);
        expect(visible).not.toContain(draft.id);
        expect((await api.listOpportunities({ includeHidden: true })).map((x) => x.id)).toContain(draft.id);

        await api.deleteOpportunity(o.id, "admin");
        expect(await api.getOpportunity(o.id)).toBeNull();
      });
    });

    describe("signups", () => {
      it("fills capacity, then waitlists with positions; duplicate signup is idempotent", async () => {
        const o = await api.createOpportunity(shift({ capacity: 2 }));
        const [a, b, c, d] = [student(), student(), student(), student()];
        const ra = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        const rb = await api.signUp({ opportunityId: o.id, studentEmail: b.email });
        const rc = await api.signUp({ opportunityId: o.id, studentEmail: c.email });
        const rd = await api.signUp({ opportunityId: o.id, studentEmail: d.email });
        expect([ra.slot, rb.slot, rc.slot, rd.slot]).toEqual(["confirmed", "confirmed", "waitlist", "waitlist"]);
        expect([ra.position, rb.position, rc.position, rd.position]).toEqual([1, 2, 1, 2]);

        // A repeat (double-tap) replays the existing row: no error, no second seat.
        const again = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        expect(again.id).toBe(ra.id);
        expect(await api.listSignups(o.id)).toHaveLength(4);
        expect(await api.getOpportunity(o.id)).toMatchObject({ confirmedCount: 2, waitlistCount: 2, spotsLeft: 0 });
      });

      it("cancelSignup promotes the first waitlisted student; cancelling for someone else is refused", async () => {
        const o = await api.createOpportunity(shift({ capacity: 1 }));
        const [a, b] = [student(), student()];
        const ra = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        const rb = await api.signUp({ opportunityId: o.id, studentEmail: b.email });
        expect(rb.slot).toBe("waitlist");

        await expect(api.cancelSignup({ signupId: ra.id, actor: b.email })).rejects.toThrow();
        await api.cancelSignup({ signupId: ra.id, actor: a.email });

        const roster = await api.listSignups(o.id);
        expect(roster).toHaveLength(1);
        expect(roster[0]).toMatchObject({ id: rb.id, slot: "confirmed", position: 1 });
        expect(await api.listSignupsForStudent(a.email)).toHaveLength(0);
      });

      it("listSignupsForOpportunities matches per-shift listSignups, skips cancelled rows, and does not double duplicate ids", async () => {
        const o1 = await api.createOpportunity(shift({ capacity: 1 }));
        const later = Date.now() + 96 * HOUR;
        const o2 = await api.createOpportunity(
          shift({ capacity: 2, startsAt: new Date(later).toISOString(), endsAt: new Date(later + 2 * HOUR).toISOString() }),
        );
        const [a, b, c] = [student(), student(), student()];
        await api.signUp({ opportunityId: o1.id, studentEmail: a.email });
        await api.signUp({ opportunityId: o1.id, studentEmail: b.email });
        const gone = await api.signUp({ opportunityId: o2.id, studentEmail: a.email });
        await api.signUp({ opportunityId: o2.id, studentEmail: c.email });
        await api.cancelSignup({ signupId: gone.id, actor: a.email });

        const key = (r: { id: string; opportunityId: string; slot: string; position: number }) =>
          `${r.opportunityId}:${r.id}:${r.slot}:${r.position}`;
        const bulk = await api.listSignupsForOpportunities([o1.id, o2.id, o1.id]);
        const perShift = [...(await api.listSignups(o1.id)), ...(await api.listSignups(o2.id))];
        expect(bulk.map(key).sort()).toEqual(perShift.map(key).sort());
        expect(bulk).toHaveLength(3);
        expect(bulk.some((r) => r.id === gone.id)).toBe(false);
        expect(await api.listSignupsForOpportunities([])).toEqual([]);
      });

      it("promotion notifies the promoted student once; markNotificationsRead clears it", async () => {
        const o = await api.createOpportunity(shift({ capacity: 1, title: "Bake sale" }));
        const [a, b] = [student(), student()];
        const ra = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        await api.signUp({ opportunityId: o.id, studentEmail: b.email });
        expect(await api.listNotifications(b.email)).toHaveLength(0);
        await api.cancelSignup({ signupId: ra.id, actor: a.email });
        const got = await api.listNotifications(b.email);
        expect(got).toHaveLength(1);
        expect(got[0]).toMatchObject({ kind: "promoted", readAt: null, body: expect.stringContaining("Bake sale") });
        expect(await api.listNotifications(a.email)).toHaveLength(0);
        await api.markNotificationsRead(b.email);
        expect((await api.listNotifications(b.email))[0].readAt).toBeTruthy();
      });

      it("signUp rejects an unknown or non-open opportunity", async () => {
        const closed = await api.createOpportunity(shift({ status: "closed" }));
        const s = student();
        await expect(api.signUp({ opportunityId: closed.id, studentEmail: s.email })).rejects.toThrow();
        await expect(api.signUp({ opportunityId: "does-not-exist", studentEmail: s.email })).rejects.toThrow();
      });
    });

    describe("attendance and hours", () => {
      it("setAttendance(true) awards hoursValue + bonus once; un-marking removes it", async () => {
        const o = await api.createOpportunity(shift({ hoursValue: 2, bonusHours: 1 }));
        const s = student();
        const r = await api.signUp({ opportunityId: o.id, studentEmail: s.email });

        await api.setAttendance({ signupId: r.id, attended: true, actor: "admin" });
        await api.setAttendance({ signupId: r.id, attended: true, actor: "admin" });
        const after = await api.getHours(s.email);
        expect(after.total).toBe(3);
        expect(after.entries).toHaveLength(1);
        expect(after.entries[0]).toMatchObject({ source: "attendance", signupId: r.id, opportunityId: o.id });

        await api.setAttendance({ signupId: r.id, attended: false, actor: "admin" });
        expect((await api.getHours(s.email)).total).toBe(0);
      });

      it("setAttendance records absent (false) distinctly from clear (null); neither keeps hours", async () => {
        const o = await api.createOpportunity(shift({ hoursValue: 2 }));
        const s = student();
        const r = await api.signUp({ opportunityId: o.id, studentEmail: s.email });
        const mark = async () => (await api.listSignups(o.id)).find((x) => x.id === r.id)!.attended;
        expect(await mark()).toBeNull();
        await api.setAttendance({ signupId: r.id, attended: true, actor: "admin" });
        expect(await mark()).toBe(true);
        await api.setAttendance({ signupId: r.id, attended: false, actor: "admin" });
        expect(await mark()).toBe(false);
        expect((await api.getHours(s.email)).total).toBe(0);
        await api.setAttendance({ signupId: r.id, attended: null, actor: "admin" });
        expect(await mark()).toBeNull();
        expect((await api.getHours(s.email)).total).toBe(0);
      });

      it("setAttendanceMany records absent for the unmarked rows", async () => {
        const o = await api.createOpportunity(shift({ hoursValue: 2, capacity: 3 }));
        const [a, b] = [student(), student()];
        const ra = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        const rb = await api.signUp({ opportunityId: o.id, studentEmail: b.email });
        await api.setAttendance({ signupId: ra.id, attended: true, actor: "admin" });
        await api.setAttendanceMany({ marks: [{ signupId: rb.id, attended: false }], actor: "admin" });
        const rows = await api.listSignups(o.id);
        expect(rows.find((x) => x.id === ra.id)!.attended).toBe(true);
        expect(rows.find((x) => x.id === rb.id)!.attended).toBe(false);
      });

      it("setAttendanceMany marks every row once and a second call restores them", async () => {
        const o = await api.createOpportunity(shift({ hoursValue: 2, capacity: 3 }));
        const [a, b] = [student(), student()];
        const ra = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        const rb = await api.signUp({ opportunityId: o.id, studentEmail: b.email });
        const done = await api.setAttendanceMany({ marks: [{ signupId: ra.id, attended: true }, { signupId: rb.id, attended: true }], actor: "admin" });
        expect(done).toEqual({ applied: 2 });
        expect((await api.getHours(a.email)).total).toBe(2);
        expect((await api.getHours(b.email)).total).toBe(2);
        await api.setAttendanceMany({ marks: [{ signupId: ra.id, attended: false }, { signupId: rb.id, attended: false }], actor: "admin" });
        expect((await api.getHours(a.email)).total).toBe(0);
        expect((await api.getHours(b.email)).total).toBe(0);
      });

      it("setAttendanceMany reports the applied count when a later mark is refused", async () => {
        const o = await api.createOpportunity(shift({ capacity: 1 }));
        const [a, b] = [student(), student()];
        const ra = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        const rb = await api.signUp({ opportunityId: o.id, studentEmail: b.email }); // waitlisted
        const r = await api.setAttendanceMany({ marks: [{ signupId: ra.id, attended: true }, { signupId: rb.id, attended: true }], actor: "admin" });
        expect(r.applied).toBe(1);
        expect(r.failure).toBeDefined();
        expect((await api.getHours(a.email)).total).toBeGreaterThan(0);
      });

      describe("one check-in per phone (#186)", () => {
        const phone = () => uniq("dev");
        const twoOnOneShift = async () => {
          const o = await api.createOpportunity(shift({ capacity: 3 }));
          const [a, b] = [student(), student()];
          const ra = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
          const rb = await api.signUp({ opportunityId: o.id, studentEmail: b.email });
          return { o, a, b, ra, rb };
        };

        const attendedOf = async (email: string, signupId: string) =>
          (await api.listSignupsForStudent(email)).find((x) => x.id === signupId)?.attended;

        it("refuses a second student on the same device for the same shift", async () => {
          const { b, ra, rb } = await twoOnOneShift();
          const d = phone();
          await api.setAttendance({ signupId: ra.id, attended: true, actor: "qr:a", deviceId: d });
          await expect(api.setAttendance({ signupId: rb.id, attended: true, actor: "qr:b", deviceId: d }))
            .rejects.toMatchObject({ name: "DataRejection", status: 409, message: expect.stringMatching(/phone already checked in someone else/) });
          expect((await api.getHours(b.email)).total).toBe(0);
          expect(await attendedOf(b.email, rb.id)).toBeNull();
        });

        it("treats the same student retrying on the same device as a no-op", async () => {
          const { a, ra } = await twoOnOneShift();
          const d = phone();
          await api.setAttendance({ signupId: ra.id, attended: true, actor: "qr:a", deviceId: d });
          await api.setAttendance({ signupId: ra.id, attended: true, actor: "qr:a", deviceId: d });
          expect((await api.getHours(a.email)).entries).toHaveLength(1);
        });

        it("allows the same device on a different shift", async () => {
          const one = await twoOnOneShift();
          const two = await twoOnOneShift();
          const d = phone();
          await api.setAttendance({ signupId: one.ra.id, attended: true, actor: "qr:a", deviceId: d });
          await api.setAttendance({ signupId: two.rb.id, attended: true, actor: "qr:b", deviceId: d });
          expect(await attendedOf(two.b.email, two.rb.id)).toBe(true);
        });

        it("lets staff mark the second student anyway, audited", async () => {
          const { b, ra, rb } = await twoOnOneShift();
          const d = phone();
          await api.setAttendance({ signupId: ra.id, attended: true, actor: "qr:a", deviceId: d });
          await api.setAttendance({ signupId: rb.id, attended: true, actor: "staff@example.test" });
          expect(await attendedOf(b.email, rb.id)).toBe(true);
          const audit = await api.listAudit(200);
          expect(audit.some((e) => e.entityId === rb.id && e.action === "signup.attendance" && e.actor === "staff@example.test")).toBe(true);
        });

        it("a staff absent mark with a deviceId binds nothing, so a second student on that phone still checks in", async () => {
          const { a, b, ra, rb } = await twoOnOneShift();
          const d = phone();
          await api.setAttendance({ signupId: ra.id, attended: false, actor: "staff@example.test", deviceId: d });
          expect(await attendedOf(a.email, ra.id)).toBe(false);
          await api.setAttendance({ signupId: rb.id, attended: true, actor: "qr:b", deviceId: d });
          expect(await attendedOf(b.email, rb.id)).toBe(true);
        });

        it("re-marking an already-absent row writes no second audit entry", async () => {
          const { ra } = await twoOnOneShift();
          await api.setAttendance({ signupId: ra.id, attended: false, actor: "staff@example.test" });
          await api.setAttendance({ signupId: ra.id, attended: false, actor: "staff@example.test" });
          const audit = await api.listAudit(200);
          expect(audit.filter((e) => e.entityId === ra.id && e.action === "signup.attendance")).toHaveLength(1);
        });

        it("clearCheckinDevice frees the phone for that shift and audits the reason", async () => {
          const { b, ra, rb } = await twoOnOneShift();
          const d = phone();
          await api.setAttendance({ signupId: ra.id, attended: true, actor: "qr:a", deviceId: d });
          await api.clearCheckinDevice({ signupId: ra.id, actor: "staff@example.test", reason: "shared phone" });
          await api.setAttendance({ signupId: rb.id, attended: true, actor: "qr:b", deviceId: d });
          expect(await attendedOf(b.email, rb.id)).toBe(true);
          const audit = await api.listAudit(200);
          expect(audit.some((e) => e.entityId === ra.id && e.action === "signup.checkin_device_clear" && e.actor === "staff@example.test" && /shared phone/.test(e.detail))).toBe(true);
        });
      });

      it("setAttendance(true) refuses a waitlisted student", async () => {
        const o = await api.createOpportunity(shift({ capacity: 1 }));
        const [a, b] = [student(), student()];
        await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        const rb = await api.signUp({ opportunityId: o.id, studentEmail: b.email });
        await expect(api.setAttendance({ signupId: rb.id, attended: true, actor: "admin" }))
          .rejects.toMatchObject({ status: 409, message: expect.stringContaining("on the waitlist") });
        expect((await api.getHours(b.email)).total).toBe(0);
      });

      it("setReflection: own present row only, plain one line, clears on blank, voided or absent rejects", async () => {
        const o = await api.createOpportunity(shift());
        const [a, b] = [student(), student()];
        const ra = await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        await api.signUp({ opportunityId: o.id, studentEmail: b.email });
        const put = (text: string, who = a.email) => api.setReflection({ signupId: ra.id, studentEmail: who, text });
        await expect(put("learned a lot")).rejects.toMatchObject({ status: 409, message: expect.stringContaining("attended") });
        await api.setAttendance({ signupId: ra.id, attended: true, actor: "admin" });
        await expect(put("hi", b.email)).rejects.toThrow();
        const r = await put("  Set up\ntables\u0007and chairs ");
        expect(r.reflection).toBe("Set up tables and chairs");
        expect(r.reflectedAt).toEqual(expect.any(String));
        expect((await api.listSignupsForStudent(a.email)).find((x) => x.id === ra.id)!.reflection).toBe("Set up tables and chairs");
        await expect(put("x".repeat(281))).rejects.toMatchObject({ status: 400 });
        expect(await put("   ")).toEqual({ reflection: null, reflectedAt: null });
        await api.setAttendance({ signupId: ra.id, attended: false, actor: "admin" });
        await expect(put("late")).rejects.toMatchObject({ status: 409 });
      });

      it("adjustHours adds a manual entry and enforces the +/-999 bound", async () => {
        const s = await rostered();
        const h = await api.adjustHours({ studentEmail: s.email, hours: 1.5, note: "n", actor: "admin" });
        expect(h.source).toBe("admin_manual");
        expect((await api.getHours(s.email)).total).toBe(1.5);
        await expect(
          api.adjustHours({ studentEmail: s.email, hours: 1000, actor: "admin" }),
        ).rejects.toThrow();
      });

      it("adjustHours refuses an email that is not on the roster and writes nothing", async () => {
        await expect(api.adjustHours({ studentEmail: email("ghost"), hours: 1, actor: "admin" }))
          .rejects.toMatchObject({ status: 403 });
        expect((await api.getHours(email("ghost"))).total).toBe(0);
      });
    });

    describe("hours batches", () => {
      async function rosterPair() {
        return [(await rostered()).email, (await rostered()).email];
      }

      it("bulk adjust replays on the same batch id, undoes once, and voided rows leave totals", async () => {
        const [a, b] = await rosterPair();
        const before = (await api.getHours(a)).total;
        const batchId = crypto.randomUUID();
        const first = await api.adjustHoursBulk({ batchId, emails: [a, b], hours: 2, actor: "admin" });
        expect(first).toMatchObject({ inserted: 2, entryCount: 2, replayed: false });
        const replay = await api.adjustHoursBulk({ batchId, emails: [a, b], hours: 2, actor: "admin" });
        expect(replay).toMatchObject({ inserted: 0, entryCount: 2, replayed: true });
        expect((await api.getHours(a)).total).toBe(before + 2);

        expect(await api.undoHoursBatch({ batchId, actor: "admin" })).toEqual({ voided: 2 });
        expect((await api.getHours(a)).total).toBe(before);
        await expect(api.undoHoursBatch({ batchId, actor: "admin" })).rejects.toMatchObject({ status: 409 });
      });

      it("audits the bulk adjust and its undo against the batch id", async () => {
        const [a, b] = await rosterPair();
        const batchId = crypto.randomUUID();
        await api.adjustHoursBulk({ batchId, emails: [a, b], hours: 1, actor: "admin" });
        await api.undoHoursBatch({ batchId, actor: "admin" });
        const forBatch = (await api.listAudit(20)).filter((e) => e.entityId === batchId).map((e) => e.action);
        expect(forBatch).toEqual(expect.arrayContaining(["hours.bulk_adjust", "hours.batch_undo"]));
      });

      it("refuses non-roster emails, an empty list and an unknown batch", async () => {
        await expect(api.adjustHoursBulk({ batchId: crypto.randomUUID(), emails: [email("ghost")], hours: 1, actor: "admin" }))
          .rejects.toMatchObject({ status: 403 });
        await expect(api.adjustHoursBulk({ batchId: crypto.randomUUID(), emails: [], hours: 1, actor: "admin" }))
          .rejects.toMatchObject({ status: 400 });
        await expect(api.undoHoursBatch({ batchId: crypto.randomUUID(), actor: "admin" }))
          .rejects.toMatchObject({ status: 404 });
      });
    });

    describe("hours requests", () => {
      it("create -> approve grants hours exactly once; deny grants nothing", async () => {
        const s = await rostered();
        const req = await api.createHoursRequest({
          studentEmail: s.email, studentName: s.name, hours: 4, justification: "Food drive",
        });
        expect(req.status).toBe("pending");
        expect((await api.listHoursRequests({ status: "pending" })).map((r) => r.id)).toContain(req.id);

        const first = await api.resolveHoursRequest({ requestId: req.id, decision: "approved", actor: "admin" });
        expect(first.awardedHoursEntryId).toBeTruthy();
        const second = await api.resolveHoursRequest({ requestId: req.id, decision: "approved", actor: "admin" });
        expect(second.awardedHoursEntryId).toBeNull();
        expect((await api.getHours(s.email)).total).toBe(4);
        expect((await api.listHoursRequests({ status: "approved" })).map((r) => r.id)).toContain(req.id);

        const s2 = await rostered();
        const r2 = await api.createHoursRequest({ studentEmail: s2.email, studentName: s2.name, hours: 2, justification: "x" });
        expect((await api.resolveHoursRequest({ requestId: r2.id, decision: "denied", actor: "admin" })).awardedHoursEntryId).toBeNull();
        expect((await api.getHours(s2.email)).total).toBe(0);

        expect((await api.listNotifications(s.email)).map((n) => n.kind)).toEqual(["hours_approved"]);
        expect((await api.listNotifications(s2.email)).map((n) => n.kind)).toEqual(["hours_denied"]);
      });
    });

    describe("triage", () => {
      it("listHoursRequests studentEmails keeps only those students, case-insensitively (#194)", async () => {
        const a = await rostered();
        const b = await rostered();
        const ra = await api.createHoursRequest({ studentEmail: a.email, studentName: a.name, hours: 1, justification: "A" });
        const rb = await api.createHoursRequest({ studentEmail: b.email, studentName: b.name, hours: 1, justification: "B" });
        const ids = (await api.listHoursRequests({ studentEmails: [a.email.toUpperCase()] })).map((r) => r.id);
        expect(ids).toContain(ra.id);
        expect(ids).not.toContain(rb.id);
        expect(await api.listHoursRequests({ studentEmails: [] })).toEqual([]);
      });

      it("a pending hours request appears as a card; resolve then undo round-trips", async () => {
        const s = await rostered();
        const req = await api.createHoursRequest({
          studentEmail: s.email, studentName: s.name, hours: 3, justification: "Poster crew",
        });
        const cardId = `hoursreq:${req.id}`;
        const cards = await api.listTriageCards();
        expect(cards.find((c) => c.id === cardId)).toMatchObject({ kind: "hours_request" });

        const res = await api.resolveTriageCard({ cardId, decision: "yes", actor: "admin" });
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect((await api.getHours(s.email)).total).toBe(3);
        expect((await api.listTriageCards()).some((c) => c.id === cardId)).toBe(false);
        expect((await api.listTriageHistory()).some((e) => e.id === res.historyId)).toBe(true);

        const undo = await api.undoTriageDecision({ historyId: res.historyId, actor: "admin" });
        expect(undo.ok).toBe(true);
        expect((await api.getHours(s.email)).total).toBe(0);

        const again = await api.undoTriageDecision({ historyId: res.historyId, actor: "admin" });
        expect(again.ok).toBe(false);
      });

      it("a flagged hours request carries flags on its card and still approves (#194)", async () => {
        const s = await rostered();
        const req = await api.createHoursRequest({
          studentEmail: s.email, studentName: s.name, hours: 2, justification: "Tabling 2030-01-05",
        });
        const cardId = `hoursreq:${req.id}`;
        const card = (await api.listTriageCards()).find((c) => c.id === cardId);
        expect(card?.flags).toEqual(expect.arrayContaining(["future_or_old", "no_shift_match"]));
        const res = await api.resolveTriageCard({ cardId, decision: "yes", actor: "admin" });
        expect(res.ok).toBe(true);
        expect((await api.getHours(s.email)).total).toBe(2);
        const flagRows = (await api.listAudit(50)).filter((e) => e.action === "hours_request.flags" && e.entityId === req.id);
        expect(flagRows).toHaveLength(1);
        expect(flagRows[0].actor).toBe("admin");
        expect(flagRows[0].detail ?? "").toMatch(/future_or_old/);
        expect(flagRows[0].detail ?? "").toMatch(/no_shift_match/);
      });

      it("approving a clean hours request writes no hours_request.flags audit row (#194)", async () => {
        const s = await rostered();
        // A shift on the student's schedule today (signup closes once it ends), so the request matches one and trips no flag.
        // Backends stamp the request with their own clock, so the shift's school day must equal "today" whatever the time: a shift starting in 5 min would land on tomorrow just before school-local midnight, so start it 5 min ago then (still open: signup closes at its end).
        const now = Date.now();
        const start = schoolDateOf(new Date(now + 5 * 60_000)) === schoolDateOf(new Date(now)) ? now + 5 * 60_000 : now - 5 * 60_000;
        const o = await api.createOpportunity(shift({
          startsAt: new Date(start).toISOString(), endsAt: new Date(start + 2 * HOUR).toISOString(),
        }));
        await api.signUp({ opportunityId: o.id, studentEmail: s.email });
        const req = await api.createHoursRequest({
          studentEmail: s.email, studentName: s.name, hours: 1, justification: "Poster crew",
        });
        const cardId = `hoursreq:${req.id}`;
        expect((await api.listTriageCards()).find((c) => c.id === cardId)?.flags ?? []).toEqual([]);
        expect((await api.resolveTriageCard({ cardId, decision: "yes", actor: "admin" })).ok).toBe(true);
        const rows = await api.listAudit(50);
        expect(rows.some((e) => e.action === "hours_request.approve" && e.entityId === req.id)).toBe(true);
        expect(rows.some((e) => e.action === "hours_request.flags" && e.entityId === req.id)).toBe(false);
      });

      it("resolveTriageCard on an unknown card reports ok:false", async () => {
        const res = await api.resolveTriageCard({ cardId: "hoursreq:nope", decision: "yes", actor: "admin" });
        expect(res.ok).toBe(false);
      });
    });

    describe("announcements", () => {
      it("create, list, delete", async () => {
        const a = await api.createAnnouncement({ body: "  Spirit week!  ", createdBy: "admin" });
        expect(a.body).toBe("Spirit week!");
        expect(a.kind).toBe("info");
        expect((await api.listAnnouncements()).map((x) => x.id)).toContain(a.id);
        expect((await api.listAnnouncements({ activeOnly: true })).map((x) => x.id)).toContain(a.id);
        await api.deleteAnnouncement(a.id, "admin");
        expect((await api.listAnnouncements()).map((x) => x.id)).not.toContain(a.id);
        await expect(api.deleteAnnouncement(a.id, "admin")).rejects.toThrow();
      });
    });

    describe("since you were last here (#197)", () => {
      const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
      const kinds = async (e: string) => (await api.recapSince(e)).lines.map((l) => l.kind);

      it("first ever visit is empty, and the first markSeen only stamps last_seen_at", async () => {
        const s = await rostered();
        await api.adjustHours({ studentEmail: s.email, hours: 2, actor: "admin" });
        expect(await api.recapSince(s.email)).toEqual({ since: null, lines: [] });
        expect(await api.markSeen(s.email)).toBe(true);
        expect((await api.recapSince(s.email)).since).toBeTruthy();
        expect((await api.recapSince(s.email)).lines).toEqual([]);
      });

      it("no changes since last visit is empty", async () => {
        const s = await rostered();
        await api.markSeen(s.email, { now: ago(HOUR) });
        expect((await api.recapSince(s.email)).lines).toEqual([]);
      });

      it("new hours plus a decided request show as two lines; the approved request's own entry is not counted twice", async () => {
        const s = await rostered();
        await api.markSeen(s.email, { now: ago(HOUR) });
        await api.adjustHours({ studentEmail: s.email, hours: 2, actor: "admin" });
        const req = await api.createHoursRequest({ studentEmail: s.email, studentName: s.name, hours: 4, justification: "Food drive" });
        expect(await kinds(s.email)).toEqual(["hours"]);
        await api.resolveHoursRequest({ requestId: req.id, decision: "approved", actor: "admin" });
        const { lines } = await api.recapSince(s.email);
        expect(lines.map((l) => l.kind)).toEqual(["hours", "requests"]);
        expect(lines[0]).toMatchObject({ count: 1, text: "+2h added" });
        expect(lines[1]).toMatchObject({ count: 1, text: "1 request approved" });
      });

      it("denied requests, promotions, staff removals and new events each get one line", async () => {
        const [a, b] = [await rostered(), await rostered()];
        await api.markSeen(a.email, { now: ago(HOUR) });
        await api.markSeen(b.email, { now: ago(HOUR) });
        const o = await api.createOpportunity(shift({ capacity: 1, status: "open" }));
        await api.signUp({ opportunityId: o.id, studentEmail: a.email });
        const rb = await api.signUp({ opportunityId: o.id, studentEmail: b.email });
        const ra = (await api.listSignupsForStudent(a.email))[0];
        await api.cancelSignup({ signupId: ra.id, actor: "admin", asAdmin: true });
        expect(rb.slot).toBe("waitlist");
        expect(await kinds(a.email)).toEqual(["shifts", "events"]);
        expect(await kinds(b.email)).toEqual(["shifts", "events"]);
        const req = await api.createHoursRequest({ studentEmail: b.email, studentName: b.name, hours: 1, justification: "x" });
        await api.resolveHoursRequest({ requestId: req.id, decision: "denied", actor: "admin" });
        const lines = (await api.recapSince(b.email)).lines;
        expect(lines.map((l) => l.kind)).toEqual(["requests", "shifts", "events"]);
        expect(lines[0].text).toBe("1 request denied");
        expect(lines.length).toBeLessThanOrEqual(4);
      });

      it("a draft shift is not a new event", async () => {
        const s = await rostered();
        await api.markSeen(s.email, { now: ago(HOUR) });
        await api.createOpportunity(shift({ status: "draft" }));
        expect(await kinds(s.email)).toEqual([]);
      });

      it("markSeen is once per session: a repeat is a no-op, and a second tab never erases unseen items", async () => {
        const s = await rostered();
        expect(await api.markSeen(s.email)).toBe(true);
        expect(await api.markSeen(s.email)).toBe(false);
        // A stale stamp is a new session, but only moves forward when nothing is unseen.
        const t = await rostered();
        await api.markSeen(t.email, { now: ago(HOUR) });
        await api.adjustHours({ studentEmail: t.email, hours: 1, actor: "admin" });
        const before = (await api.recapSince(t.email)).since;
        expect(await api.markSeen(t.email)).toBe(false);
        expect(await kinds(t.email)).toEqual(["hours"]);
        expect((await api.recapSince(t.email)).since).toBe(before);
        // Explicit dismiss always moves it.
        expect(await api.markSeen(t.email, { dismiss: true })).toBe(true);
        expect(await kinds(t.email)).toEqual([]);
      });

      it("an old stamp with nothing unseen moves forward at the next session start", async () => {
        const s = await rostered();
        await api.markSeen(s.email, { now: ago(HOUR) });
        expect(await api.markSeen(s.email)).toBe(true);
        expect(await api.markSeen(s.email)).toBe(false);
      });

      it("an unrostered email is empty and markSeen is a no-op", async () => {
        const e = email("ghost");
        expect(await api.recapSince(e)).toEqual({ since: null, lines: [] });
        expect(await api.markSeen(e, { dismiss: true })).toBe(false);
      });
    });

    describe("audit", () => {
      it("records an action with its actor, newest first", async () => {
        const a = await api.createAnnouncement({ body: uniq("audit "), createdBy: "audit-actor@example.test" });
        const log = await api.listAudit(10);
        expect(log.length).toBeGreaterThan(0);
        expect(log.length).toBeLessThanOrEqual(10);
        expect(log[0]).toMatchObject({ actor: "audit-actor@example.test", action: "announcement.create", entityId: a.id });
      });
    });
  });
}
