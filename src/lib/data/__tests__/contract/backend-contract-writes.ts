// Contract cases for the DataAPI writes the main contract file does not reach.
// Backend-agnostic: public interface only, own fixtures.
import { describe, expect, it } from "vitest";
import type { DataAPI } from "../../index";
import type { ShiftTemplate } from "../../../types";
import { email, uniq } from "./backend-contract";

const template = (over: Partial<ShiftTemplate> = {}): ShiftTemplate => ({
  title: uniq("Tpl "), description: "d", location: "Gym", startTime: "15:00",
  durationMinutes: 60, capacity: 3, hoursValue: 1, bonusHours: 0, ...over,
});
const eventInput = (over: Record<string, unknown> = {}) => ({
  name: uniq("Event "), welcomeMessage: "hi", category: "", defaultLocation: "Gym",
  color: "#336699", createdBy: "contract@example.test", ...over,
});
const DATES = ["2099-03-02", "2099-03-03", "2099-03-04"];

export function describeWriteContract(getApi: () => DataAPI) {
  describe("account writes", () => {
    const mk = async (name = "Ann") => {
      const e = email("w");
      await getApi().createAccount({ email: e, name, passwordHash: "h1", role: "student" });
      return e;
    };

    it("bumpSessionGeneration increments the generation; unknown email does not throw", async () => {
      const api = getApi();
      const e = await mk();
      const before = (await api.getAccount(e))!.sessionGeneration;
      await api.bumpSessionGeneration(e);
      expect((await api.getAccount(e))!.sessionGeneration).toBe(before + 1);
      await expect(api.bumpSessionGeneration(email("ghost"))).resolves.toBeUndefined();
    });

    it("setAccountPassword stores the hash and invalidates sessions; unknown email rejected", async () => {
      const api = getApi();
      const e = await mk();
      const before = (await api.getAccount(e))!.sessionGeneration;
      await api.setAccountPassword({ email: e, passwordHash: "h2", actor: "admin" });
      const after = (await api.getAccount(e))!;
      expect(after.passwordHash).toBe("h2");
      expect(after.sessionGeneration).toBeGreaterThan(before);
      await expect(api.setAccountPassword({ email: email("ghost"), passwordHash: "x", actor: "admin" })).rejects.toThrow();
    });

    it("reset codes: redeem once, reuse and wrong codes share one rejection, 5 wrong attempts lock, parallel issues leave one live code", async () => {
      const api = getApi();
      const h = (n: number) => new Uint8Array(32).fill(n);
      const rejected = { status: 400, message: /didn't work/ };
      const e = await mk();
      await api.issueResetCode({ email: e, codeHash: h(1), actor: "staff@example.test" });
      await api.redeemResetCode({ email: e, codeHash: h(1), passwordHash: "reset-hash" });
      const used = (await api.getAccount(e))!;
      expect(used.passwordHash).toBe("reset-hash");
      await expect(api.redeemResetCode({ email: e, codeHash: h(1), passwordHash: "again" })).rejects.toMatchObject(rejected);
      expect((await api.getAccount(e))!.passwordHash).toBe("reset-hash");

      await api.issueResetCode({ email: e, codeHash: h(2), actor: "staff@example.test" });
      for (let i = 0; i < 5; i++) await expect(api.redeemResetCode({ email: e, codeHash: h(9), passwordHash: "x" })).rejects.toMatchObject(rejected);
      await expect(api.redeemResetCode({ email: e, codeHash: h(2), passwordHash: "x" })).rejects.toMatchObject(rejected);

      await Promise.all([
        api.issueResetCode({ email: e, codeHash: h(3), actor: "a@example.test" }),
        api.issueResetCode({ email: e, codeHash: h(4), actor: "b@example.test" }),
      ]);
      const outcomes = await Promise.allSettled([3, 4].map((n) => api.redeemResetCode({ email: e, codeHash: h(n), passwordHash: `p${n}` })));
      expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);

      await expect(api.issueResetCode({ email: email("ghost"), codeHash: h(5), actor: "a" })).rejects.toThrow();
    });

    it("calendar tokens: roster-bound, one active hash per student, regenerating revokes the old one, unknown student rejected", async () => {
      const api = getApi();
      const h = (n: number) => new Uint8Array(32).fill(n);
      const e = `${uniq("ct")}@students.esuhsd.org`;
      const row = { email: e, studentId: String(30_000_000 + (Date.now() % 1_000_000)).slice(-9), firstName: "Cal", lastName: "Feed", gradeLevel: 10 };
      const dry = await api.upsertRosterBatch({ rows: [row], dryRun: true, actor: "admin", fileName: "contract.csv" });
      await api.upsertRosterBatch({ rows: [row], dryRun: false, actor: "admin", fileName: "contract.csv", diffHash: dry.hash });
      expect(await api.getCalendarTokenInfo(e)).toBeNull();
      await api.issueCalendarToken({ email: e, tokenHash: h(21), actor: e });
      expect(await api.findCalendarTokenOwner(h(21))).toBe(e);
      expect(await api.getCalendarTokenInfo(e)).not.toBeNull();
      await api.issueCalendarToken({ email: e, tokenHash: h(22), actor: e });
      expect(await api.findCalendarTokenOwner(h(21))).toBeNull();
      expect(await api.findCalendarTokenOwner(h(22))).toBe(e);
      expect(await api.findCalendarTokenOwner(h(23))).toBeNull();
      await expect(api.issueCalendarToken({ email: email("ghost"), tokenHash: h(24), actor: "a" })).rejects.toThrow();
    });

    it("setAccountName renames the account", async () => {
      const api = getApi();
      const e = await mk("Old Name");
      await api.setAccountName({ email: e, name: "  New Name  ", actor: "admin" });
      expect((await api.getAccount(e))?.name).toBe("New Name");
    });

    it("renameStudentEmail moves account, profile, signups and hours; taken or unknown email rejected", async () => {
      const api = getApi();
      const e = await mk();
      const taken = await mk();
      await api.setStudentProfile({
        email: e, name: "Ann", gradeLevel: 10, studentId: "123", asbPeriod: "P4",
        officerScope: "none", officerRole: null, actor: "admin",
      });
      await api.adjustHours({ studentEmail: e, hours: 2, actor: "admin" });
      const o = await api.createOpportunity({
        title: uniq("S "), description: "", location: "", category: "",
        startsAt: new Date(Date.now() + 48 * 3600_000).toISOString(),
        endsAt: new Date(Date.now() + 50 * 3600_000).toISOString(),
        capacity: 2, hoursValue: 1, color: "#000000", status: "open", createdBy: "admin",
      });
      await api.signUp({ opportunityId: o.id, studentEmail: e });
      const hr = await api.createHoursRequest({ studentEmail: e, studentName: "Ann", hours: 1, justification: "x" });
      await api.resolveHoursRequest({ requestId: hr.id, decision: "denied", actor: "admin" });

      await expect(api.renameStudentEmail({ oldEmail: e, newEmail: taken, actor: "admin" })).rejects.toThrow();
      await expect(api.renameStudentEmail({ oldEmail: email("ghost"), newEmail: email("n"), actor: "admin" })).rejects.toThrow();

      const next = email("moved");
      await api.renameStudentEmail({ oldEmail: e, newEmail: next, actor: "admin" });
      expect(await api.getAccount(e)).toBeNull();
      expect((await api.getAccount(next))?.email).toBe(next);
      expect((await api.getStudentProfile(next))?.studentId).toBe("123");
      expect((await api.getHours(next)).total).toBe(2);
      expect((await api.getHours(e)).total).toBe(0);
      expect(await api.listSignupsForStudent(next)).toHaveLength(1);
      expect(await api.listSignupsForStudent(e)).toHaveLength(0);
      expect(await api.listNotifications(next)).toHaveLength(1);
      expect(await api.listNotifications(e)).toHaveLength(0);
    });

    it("permanentlyDeleteStudent removes the account, hours and signups; unknown email rejected", async () => {
      const api = getApi();
      const e = await mk();
      await api.adjustHours({ studentEmail: e, hours: 2, actor: "admin" });
      await api.sendStudentMessage({ studentEmail: e, body: "hi", author: "admin" });
      const hr = await api.createHoursRequest({ studentEmail: e, studentName: "Ann", hours: 1, justification: "x" });
      await api.resolveHoursRequest({ requestId: hr.id, decision: "denied", actor: "admin" });
      expect(await api.listNotifications(e)).toHaveLength(1);
      await api.permanentlyDeleteStudent({ email: e, actor: "admin" });
      expect(await api.getAccount(e)).toBeNull();
      expect(await api.listNotifications(e)).toHaveLength(0);
      expect((await api.getHours(e)).total).toBe(0);
      expect(await api.listStudentMessages(e)).toHaveLength(0);
      await expect(api.permanentlyDeleteStudent({ email: e, actor: "admin" })).rejects.toThrow();
    });
  });

  describe("student profile writes", () => {
    it("setStudentGrade sets and clears the grade, keeping other profile fields", async () => {
      const api = getApi();
      const e = email("g");
      await api.setStudentProfile({
        email: e, name: "Gus", gradeLevel: 9, studentId: "42", asbPeriod: "P2",
        officerScope: "none", officerRole: null, actor: "admin",
      });
      await api.setStudentGrade({ email: e, name: "Gus", gradeLevel: 11, actor: "admin" });
      expect(await api.getStudentProfile(e)).toMatchObject({ gradeLevel: 11, studentId: "42", asbPeriod: "P2" });
      await api.setStudentGrade({ email: e, name: "Gus", gradeLevel: null, actor: "admin" });
      expect((await api.getStudentProfile(e))?.gradeLevel).toBeNull();
    });

    it("setStudentProfile upserts; officerRole is dropped when scope is none", async () => {
      const api = getApi();
      const e = email("p");
      expect(await api.getStudentProfile(e)).toBeNull();
      await api.setStudentProfile({
        email: e, name: "Pat", gradeLevel: 12, studentId: "7", asbPeriod: "P1",
        officerScope: "class", officerRole: "president", actor: "admin",
      });
      expect(await api.getStudentProfile(e)).toMatchObject({
        gradeLevel: 12, studentId: "7", asbPeriod: "P1", officerScope: "class", officerRole: "president",
      });
      await api.setStudentProfile({
        email: e, name: "Pat", gradeLevel: 12, studentId: "8", asbPeriod: null,
        officerScope: "none", officerRole: "president", actor: "admin",
      });
      expect(await api.getStudentProfile(e)).toMatchObject({ studentId: "8", asbPeriod: null, officerScope: "none", officerRole: null });
    });

    it("sendStudentMessage is visible to the recipient only, body trimmed", async () => {
      const api = getApi();
      const [a, b] = [email("a"), email("b")];
      const m = await api.sendStudentMessage({ studentEmail: a, body: "  hello  ", author: "admin" });
      expect(m).toMatchObject({ body: "hello", author: "admin", studentEmail: a, signupId: null });
      expect((await api.listStudentMessages(a)).map((x) => x.id)).toContain(m.id);
      expect(await api.listStudentMessages(b)).toHaveLength(0);
    });
  });

  describe("event writes", () => {
    const plan = (api: DataAPI, over: Record<string, unknown> = {}) =>
      api.createEventPlan({
        event: eventInput(), series: { template: template(), schedule: { kind: "dates", dates: DATES } },
        status: "open", actor: "admin", ...over,
      });

    it("createEventPlan expands a dates schedule into shifts under one series", async () => {
      const api = getApi();
      const p = await plan(api);
      expect(p.series).toHaveLength(1);
      expect(p.shifts).toHaveLength(3);
      expect(new Set(p.shifts.map((x) => x.eventId))).toEqual(new Set([p.event.id]));
      expect(await api.listSeries(p.event.id)).toHaveLength(1);
      for (const sh of p.shifts) expect((await api.getOpportunity(sh.id))?.status).toBe("open");
    });

    it("createEventPlan with only explicit shifts makes a one-off event; a bad schedule is rejected and leaves nothing", async () => {
      const api = getApi();
      const start = new Date(Date.now() + 72 * 3600_000);
      const p = await api.createEventPlan({
        event: eventInput(), status: "open", actor: "admin",
        shifts: [{ startsAt: start.toISOString(), endsAt: new Date(+start + 3600_000).toISOString(), template: template() }],
      });
      expect(p.series).toHaveLength(0);
      expect(p.shifts).toHaveLength(1);

      const name = uniq("Bad ");
      const before = (await api.listOpportunities({ includeHidden: true })).length;
      await expect(api.createEventPlan({
        event: eventInput({ name }), status: "open", actor: "admin",
        series: { template: template(), schedule: { kind: "dates", dates: [] } },
      })).rejects.toThrow();
      expect((await api.listOpportunities({ includeHidden: true })).length).toBe(before);
    });

    it("copyEvent shifts by a whole-day delta, defaults to draft, copies no signups; unknown event rejected", async () => {
      const api = getApi();
      const src = await plan(api);
      const s = { email: email("c"), name: "Cy" };
      await api.signUp({ opportunityId: src.shifts[0].id, studentEmail: s.email });

      const copy = await api.copyEvent({ eventId: src.event.id, firstDate: "2099-06-10", name: "Copied", actor: "admin" });
      expect(copy.event.id).not.toBe(src.event.id);
      expect(copy.event.name).toBe("Copied");
      expect(copy.shifts).toHaveLength(3);
      expect(copy.shifts.every((x) => x.status === "draft")).toBe(true);
      const days = copy.shifts.map((x) => x.startsAt.slice(0, 10)).sort();
      expect(days[0] < days[1] && days[1] < days[2]).toBe(true);
      expect(Math.round((+new Date(days[2]) - +new Date(days[0])) / 86400_000)).toBe(2);
      for (const sh of copy.shifts) expect(await api.listSignups(sh.id)).toHaveLength(0);
      expect(await api.listSignups(src.shifts[0].id)).toHaveLength(1);

      await expect(api.copyEvent({ eventId: "nope", firstDate: "2099-06-10", actor: "admin" })).rejects.toThrow();
    });

    it("updateEvent patches fields and protects id/createdBy; unknown event rejected", async () => {
      const api = getApi();
      const p = await plan(api);
      const upd = await api.updateEvent(p.event.id, { name: "Renamed", welcomeMessage: "yo" }, "admin");
      expect(upd).toMatchObject({ id: p.event.id, name: "Renamed", welcomeMessage: "yo", createdBy: p.event.createdBy });
      await expect(api.updateEvent("nope", { name: "x" }, "admin")).rejects.toThrow();
    });

    it("updateEvent with one field leaves the other fields untouched", async () => {
      const api = getApi();
      const p = await plan(api);
      await api.updateEvent(p.event.id, { welcomeMessage: "hi", category: "Dance" }, "admin");
      const upd = await api.updateEvent(p.event.id, { name: "Only the name" }, "admin");
      expect(upd).toMatchObject({ name: "Only the name", welcomeMessage: "hi", category: "Dance" });
    });

    it("updateSeries at series scope retitles every occurrence; occurrence scope detaches only that shift", async () => {
      const api = getApi();
      const p = await plan(api);
      const sr = p.series[0];
      const sorted = [...p.shifts].sort((a, b) => a.startsAt.localeCompare(b.startsAt));

      const all = await api.updateSeries({
        seriesId: sr.id, opportunityId: sorted[0].id, scope: "series", template: { title: "Series Title" }, actor: "admin",
      });
      expect(all.shifts.map((x) => x.title)).toEqual(["Series Title", "Series Title", "Series Title"]);

      const one = await api.updateSeries({
        seriesId: sr.id, opportunityId: sorted[1].id, scope: "occurrence", template: { title: "Just Me" }, actor: "admin",
      });
      const byId = new Map(one.shifts.map((x) => [x.id, x]));
      expect(byId.get(sorted[1].id)).toMatchObject({ title: "Just Me", seriesId: null });
      expect(byId.get(sorted[0].id)?.title).toBe("Series Title");
      expect(byId.get(sorted[2].id)?.title).toBe("Series Title");

      await expect(api.updateSeries({
        seriesId: sr.id, opportunityId: sorted[0].id, scope: "occurrence", schedule: { kind: "dates", dates: DATES }, actor: "admin",
      })).rejects.toThrow();
      await expect(api.updateSeries({
        seriesId: "nope", opportunityId: sorted[0].id, scope: "series", actor: "admin",
      })).rejects.toThrow();
    });

    it("deleteEvent removes the event, series and shifts (and their signups)", async () => {
      const api = getApi();
      const p = await plan(api);
      const sid = p.shifts[0].id;
      await api.signUp({ opportunityId: sid, studentEmail: email("d") });
      await api.deleteEvent(p.event.id, "admin");
      expect(await api.getOpportunity(sid)).toBeNull();
      expect(await api.listSeries(p.event.id)).toHaveLength(0);
      for (const sh of p.shifts) expect(await api.getOpportunity(sh.id)).toBeNull();
    });
  });

  describe("delete guards (#147)", () => {
    const shiftIn = (api: DataAPI) => {
      const start = Date.now() + 48 * 3600_000;
      return api.createOpportunity({
        title: uniq("Guard "), description: "d", location: "Gym", category: "",
        startsAt: new Date(start).toISOString(), endsAt: new Date(start + 2 * 3600_000).toISOString(),
        capacity: 3, hoursValue: 2, color: "#336699", status: "open", createdBy: "contract@example.test",
      });
    };
    const plan = (api: DataAPI) => api.createEventPlan({
      event: eventInput(), series: { template: template({ hoursValue: 2 }), schedule: { kind: "dates", dates: DATES } },
      status: "open", actor: "admin",
    });
    const attend = async (api: DataAPI, opportunityId: string) => {
      const s = await api.signUp({ opportunityId, studentEmail: email("g") });
      await api.setAttendance({ signupId: s.id, attended: true, actor: "admin" });
    };
    const refused = (p: Promise<unknown>) =>
      expect(p).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/1 signups and 2 h of credit\. Archive it instead/) });

    it("deleteOpportunity is refused (409, GZ010 counts) once attended or credited; archive hides it and keeps hours", async () => {
      const api = getApi();
      const o = await shiftIn(api);
      await attend(api, o.id);
      await refused(api.deleteOpportunity(o.id, "admin"));
      expect(await api.getOpportunity(o.id)).not.toBeNull();
      await api.archiveOpportunity(o.id, "admin");
      expect((await api.listOpportunities()).map((x) => x.id)).not.toContain(o.id);
      expect((await api.listOpportunities({ includeHidden: true })).map((x) => x.id)).toContain(o.id);
    });

    it("deleteEvent is refused with history; archiveEvent hides the event and its shifts", async () => {
      const api = getApi();
      const p = await plan(api);
      await attend(api, p.shifts[0].id);
      await refused(api.deleteEvent(p.event.id, "admin"));
      await api.archiveEvent(p.event.id, "admin");
      expect((await api.listEventPlans()).map((x) => x.event.id)).not.toContain(p.event.id);
      expect((await api.listOpportunities()).map((x) => x.id)).not.toContain(p.shifts[0].id);
    });

    it("a shift with only unattended signups still deletes", async () => {
      const api = getApi();
      const o = await shiftIn(api);
      await api.signUp({ opportunityId: o.id, studentEmail: email("g") });
      await api.deleteOpportunity(o.id, "admin");
      expect(await api.getOpportunity(o.id)).toBeNull();
    });
  });

  describe("triage, messages, import", () => {
    // Crediting hours needs a roster row (0030 FK), and createAccount adds one.
    const enroll = (api: DataAPI, s: { studentEmail: string; studentName: string }) =>
      api.createAccount({ email: s.studentEmail, name: s.studentName, passwordHash: "h", role: "student" });
    const resolveTwo = async (api: DataAPI) => {
      const s1 = { studentEmail: email("t1"), studentName: "T One" };
      const s2 = { studentEmail: email("t2"), studentName: "T Two" };
      await enroll(api, s1); await enroll(api, s2);
      const r1 = await api.createHoursRequest({ ...s1, hours: 3, justification: "a" });
      const r2 = await api.createHoursRequest({ ...s2, hours: 2, justification: "b" });
      const d1 = await api.resolveTriageCard({ cardId: `hoursreq:${r1.id}`, decision: "yes", actor: "admin" });
      const d2 = await api.resolveTriageCard({ cardId: `hoursreq:${r2.id}`, decision: "yes", actor: "admin" });
      if (!d1.ok || !d2.ok) throw new Error("resolve failed");
      return { s1, s2, d1, d2 };
    };

    it("undoTriageFrom on a lone decision reverts it; a repeat or unknown id reports ok:false", async () => {
      const api = getApi();
      const s = { studentEmail: email("t0"), studentName: "T Zero" };
      await enroll(api, s);
      const r = await api.createHoursRequest({ ...s, hours: 3, justification: "a" });
      const d = await api.resolveTriageCard({ cardId: `hoursreq:${r.id}`, decision: "yes", actor: "admin" });
      if (!d.ok) throw new Error("resolve failed");
      expect((await api.getHours(s.studentEmail)).total).toBe(3);
      const res = await api.undoTriageFrom({ historyId: d.historyId, actor: "admin" });
      expect(res).toMatchObject({ ok: true, revertedCount: 1 });
      expect((await api.getHours(s.studentEmail)).total).toBe(0);
      expect(await api.undoTriageFrom({ historyId: d.historyId, actor: "admin" })).toMatchObject({ ok: false, revertedCount: 0 });
      expect((await api.undoTriageFrom({ historyId: "nope", actor: "admin" })).ok).toBe(false);
    });

    // REAL BUG (mock backend, src/lib/data/mock/triage.ts undoTriageFrom):
    // triageHistory is newest-first, but the mock does slice(anchorIndex),
    // which selects the anchor and OLDER entries. The DataAPI contract (and
    // the supabase backend, `at >= anchor`) revert the anchor and NEWER ones.
    it("undoTriageFrom on an older decision reverts it and every newer one", async () => {
      const api = getApi();
      const { s1, s2, d1 } = await resolveTwo(api);
      const res = await api.undoTriageFrom({ historyId: d1.historyId, actor: "admin" });
      expect(res).toMatchObject({ ok: true, revertedCount: 2 });
      expect((await api.getHours(s1.studentEmail)).total).toBe(0);
      expect((await api.getHours(s2.studentEmail)).total).toBe(0);
    });

    describe("upsertRosterBatch", () => {
      const run = Date.now() % 1_000_000;
      const mkRow = (n: number, over: Record<string, unknown> = {}) => ({
        email: `${uniq("rb")}@students.esuhsd.org`, studentId: String(10_000_000 + run * 10 + n).slice(-9),
        firstName: "Ro", lastName: "Ster", gradeLevel: 10, ...over,
      });
      const call = (rows: ReturnType<typeof mkRow>[], dryRun: boolean, diffHash?: string) =>
        getApi().upsertRosterBatch({ rows, dryRun, actor: "admin", fileName: "contract.csv", diffHash });

      it("inserts new, updates existing, and a repeat import is a no-op", async () => {
        const a = mkRow(1), b = mkRow(2);
        const dry = await call([a, b], true);
        expect(dry.new).toEqual(expect.arrayContaining([a.email, b.email]));
        expect(dry.bad).toEqual([]);
        const first = await call([a, b], false, dry.hash);
        expect(first.new).toEqual(expect.arrayContaining([a.email, b.email]));

        const again = await call([a, b], true);
        expect(again.new).not.toContain(a.email);
        expect(again.changed.map((c) => c.email)).not.toContain(a.email);

        const edited = { ...a, gradeLevel: 11, preferredName: "Roey" };
        const dry2 = await call([edited, b], true);
        expect(dry2.changed).toContainEqual({ email: a.email, fields: expect.arrayContaining(["grade_level", "preferred_name"]) });
        await call([edited, b], false, dry2.hash);
        const dry3 = await call([edited, b], true);
        expect(dry3.new).toEqual([]);
        expect(dry3.changed).toEqual([]);
        expect(dry3.deactivated).toEqual([]);
        expect(dry3.unchanged).toBe(2);
      });

      it("reports bad rows and rejects a stale hash, an unfixed commit and an empty file", async () => {
        const good = mkRow(3), badRow = mkRow(4, { gradeLevel: 13 });
        const dry = await call([good, badRow], true);
        expect(dry.bad).toEqual([{ row: 2, reason: expect.stringMatching(/grade/i) }]);
        await expect(call([good, badRow], false, dry.hash)).rejects.toMatchObject({ name: "DataRejection", status: 422 });
        await expect(call([good], false, "stale")).rejects.toMatchObject({ name: "DataRejection", status: 409 });
        await expect(call([], true)).rejects.toMatchObject({ name: "DataRejection", status: 422 });
      });
    });
  });
}

// Signup rules enforced by signup_atomic / cancel_signup (Postgres) and the
// mock's core fns. Same scenarios, same status + copy on both backends.
export function describeSignupRulesContract(getApi: () => DataAPI) {
  const HOUR = 3600_000;
  const mkShift = (startH: number, endH: number, over: Record<string, unknown> = {}) => {
    const t0 = Date.now() + 72 * HOUR;
    return getApi().createOpportunity({
      title: uniq("Rule "), description: "c", location: "Gym", category: "",
      startsAt: new Date(t0 + startH * HOUR).toISOString(), endsAt: new Date(t0 + endH * HOUR).toISOString(),
      capacity: 5, hoursValue: 1, color: "#336699", status: "open", createdBy: "contract@example.test", ...over,
    });
  };
  const who = () => ({ email: email("rule"), name: uniq("Name ") });

  describe("signup rules", () => {
    it("keeps a grade-restricted target closed to an ineligible swap", async () => {
      const api = getApi();
      const plan = await api.createEventPlan({ event: eventInput(), series: { template: template(), schedule: { kind: "dates", dates: DATES } }, status: "open", actor: "admin" });
      const [a, b] = plan.shifts;
      const owner = who();
      await api.createAccount({ email: owner.email, name: owner.name, passwordHash: "h", role: "student" });
      await api.setStudentGrade({ email: owner.email, name: owner.name, gradeLevel: 9, actor: "admin" });
      const first = await api.signUp({ opportunityId: a.id, studentEmail: owner.email });
      await api.updateOpportunity(b.id, { eligibleGrades: [11, 12] }, "admin");
      expect((await api.getOpportunity(b.id))?.eligibleGrades).toEqual([11, 12]);
      await expect(api.signUp({ opportunityId: b.id, studentEmail: owner.email, fromSignupId: first.id }))
        .rejects.toMatchObject({ status: 403, code: "GZ002" });
      expect((await api.listSignups(a.id)).map((s) => s.id)).toContain(first.id);
    });

    it("moves to an open event date and promotes the source waitlist", async () => {
      const api = getApi();
      const plan = await api.createEventPlan({ event: eventInput(), series: { template: template({ capacity: 1 }), schedule: { kind: "dates", dates: DATES } }, status: "open", actor: "admin" });
      const [a, b] = plan.shifts;
      const owner = who(), waiter = who();
      await api.createAccount({ email: owner.email, name: owner.name, passwordHash: "h", role: "student" });
      await api.createAccount({ email: waiter.email, name: waiter.name, passwordHash: "h", role: "student" });
      const first = await api.signUp({ opportunityId: a.id, studentEmail: owner.email });
      await expect(api.signUp({ opportunityId: a.id, studentEmail: owner.email, fromSignupId: first.id })).rejects.toMatchObject({ code: "GZ015" });
      const waiting = await api.signUp({ opportunityId: a.id, studentEmail: waiter.email });
      const moved = await api.signUp({ opportunityId: b.id, studentEmail: owner.email, fromSignupId: first.id });
      expect(moved.slot).toBe("confirmed");
      expect((await api.listSignups(a.id)).map((s) => [s.id, s.slot])).toEqual([[waiting.id, "confirmed"]]);
      expect((await api.listSignups(b.id)).map((s) => s.id)).toEqual([moved.id]);
    });

    it("keeps the source when the target is full or a concurrent signup takes its last seat", async () => {
      const api = getApi();
      const plan = await api.createEventPlan({ event: eventInput(), series: { template: template({ capacity: 1 }), schedule: { kind: "dates", dates: DATES } }, status: "open", actor: "admin" });
      const [a, b, c] = plan.shifts;
      const owner = who(), other = who();
      for (const s of [owner, other]) await api.createAccount({ email: s.email, name: s.name, passwordHash: "h", role: "student" });
      const first = await api.signUp({ opportunityId: a.id, studentEmail: owner.email });
      await api.signUp({ opportunityId: b.id, studentEmail: other.email });
      await expect(api.signUp({ opportunityId: b.id, studentEmail: owner.email, fromSignupId: first.id }))
        .rejects.toMatchObject({ status: 409, message: "That time is full. You still have your original spot." });
      const race = await Promise.allSettled([
        api.signUp({ opportunityId: c.id, studentEmail: owner.email, fromSignupId: first.id }),
        api.signUp({ opportunityId: c.id, studentEmail: other.email }),
      ]);
      expect((await api.listSignups(c.id)).filter((s) => s.slot === "confirmed")).toHaveLength(1);
      expect((await api.listSignupsForStudent(owner.email))).toHaveLength(1);
      const rejected = race.filter((r) => r.status === "rejected");
      expect(rejected.length).toBeLessThanOrEqual(1);
      for (const result of rejected) expect(result.reason).toMatchObject({ code: "GZ016" });
      expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(2 - rejected.length);
      const onC = (await api.listSignups(c.id)).find((s) => s.studentEmail === owner.email);
      expect((await api.listSignups(a.id)).some((s) => s.id === first.id)).toBe(!onC);
    });

    it("does not move a marked signup or a signup owned by another student", async () => {
      const api = getApi();
      const plan = await api.createEventPlan({ event: eventInput(), series: { template: template(), schedule: { kind: "dates", dates: DATES } }, status: "open", actor: "admin" });
      const [a, b] = plan.shifts;
      const owner = who(), other = who();
      for (const s of [owner, other]) await api.createAccount({ email: s.email, name: s.name, passwordHash: "h", role: "student" });
      const first = await api.signUp({ opportunityId: a.id, studentEmail: owner.email });
      await expect(api.signUp({ opportunityId: b.id, studentEmail: other.email, fromSignupId: first.id })).rejects.toMatchObject({ status: 409, code: "GZ014" });
      await api.setAttendance({ signupId: first.id, attended: true, actor: "admin" });
      await expect(api.signUp({ opportunityId: b.id, studentEmail: owner.email, fromSignupId: first.id })).rejects.toMatchObject({ status: 409, code: "GZ004" });
      expect((await api.listSignups(a.id)).map((s) => s.id)).toContain(first.id);
    });

    it("overlap is a 409 naming the clash; back-to-back is allowed", async () => {
      const api = getApi();
      const s = who();
      const a = await mkShift(0, 2);
      const clash = await mkShift(1, 3);
      const next = await mkShift(2, 4);
      await api.signUp({ opportunityId: a.id, studentEmail: s.email });
      await expect(api.signUp({ opportunityId: clash.id, studentEmail: s.email }))
        .rejects.toMatchObject({ status: 409, message: expect.stringContaining(`already signed up for ${a.title}`) });
      await expect(api.signUp({ opportunityId: next.id, studentEmail: s.email })).resolves.toBeTruthy();
    });

    it("double-tap returns the same signup, never a 409, with or without a request id", async () => {
      const api = getApi();
      const s = who();
      const o = await mkShift(0, 2);
      const rid = crypto.randomUUID();
      const first = await api.signUp({ opportunityId: o.id, studentEmail: s.email, requestId: rid });
      const again = await api.signUp({ opportunityId: o.id, studentEmail: s.email, requestId: rid });
      const noId = await api.signUp({ opportunityId: o.id, studentEmail: s.email });
      expect(again.id).toBe(first.id);
      expect(noId.id).toBe(first.id);
      expect(await api.listSignups(o.id)).toHaveLength(1);
    });

    it("self-cancel is refused once attendance is marked; staff can still remove", async () => {
      const api = getApi();
      const s = who();
      const o = await mkShift(0, 2);
      const r = await api.signUp({ opportunityId: o.id, studentEmail: s.email });
      await api.setAttendance({ signupId: r.id, attended: true, actor: "admin" });
      await expect(api.cancelSignup({ signupId: r.id, actor: s.email }))
        .rejects.toMatchObject({ status: 409, message: "This shift already started. Ask your ASB advisor to change it." });
      await api.cancelSignup({ signupId: r.id, actor: "admin", asAdmin: true });
      expect((await api.listSignups(o.id)).some((x) => x.id === r.id)).toBe(false);
    });

    it("a closed shift is a 409 and cancelling twice is a no-op", async () => {
      const api = getApi();
      const s = who();
      const closed = await mkShift(0, 2, { status: "closed" });
      await expect(api.signUp({ opportunityId: closed.id, studentEmail: s.email }))
        .rejects.toMatchObject({ status: 409 });
      const o = await mkShift(0, 2);
      const r = await api.signUp({ opportunityId: o.id, studentEmail: s.email });
      await api.cancelSignup({ signupId: r.id, actor: s.email });
      await expect(api.cancelSignup({ signupId: r.id, actor: s.email })).resolves.toBeUndefined();
    });
  });
}
