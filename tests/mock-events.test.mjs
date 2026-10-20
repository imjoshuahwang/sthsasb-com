// Wave 2 (Lane Karina) smoke tests for the in-memory parent-event model.
// Deliberately narrow: the invariants the work order calls out by name —
// seed backfill, the legacy createOpportunity path, createEventPlan atomicity,
// copyEvent's relative timing, updateSeries scoping, and bonus-hour
// idempotence. Wave 4 owns real coverage.
import { test, mock } from "node:test";
// Fixtures use fixed October-December 2026 dates; freeze the clock before them
// so signUp's "already ended" guard does not time-bomb these tests.
mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-01T12:00:00Z") });
import assert from "node:assert/strict";
import { register } from "node:module";

// mock.ts and its import chain use extensionless relative specifiers
// ("../types", "./derive", "../opportunities"). Node's TypeScript stripping
// runs them through the normal ESM resolver, which does not guess extensions,
// so a plain `import` of mock.ts fails with ERR_MODULE_NOT_FOUND. Rather than
// touching source files that other lanes own, this test registers a tiny
// in-file resolve hook that tries `.ts` / `/index.ts` before giving up. It
// affects nothing outside this process.
const resolver = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  // "server-only" is a Next build-time alias, not a real installed package
  // (src/lib/data/seed/roster.ts imports it as a guard against a client
  // bundle pulling in the roster). Plain \`node --test\` cannot resolve it, so
  // stub it as an empty module rather than weakening the guard in product code.
  if (specifier === "server-only" || specifier === "client-only") {
    return { url: "data:text/javascript,", shortCircuit: true };
  }
  if (specifier.startsWith(".") && !/\\.[mc]?[jt]sx?$/.test(specifier)) {
    const base = new URL(specifier, context.parentURL).href;
    for (const candidate of [base + ".ts", base + "/index.ts", base + ".tsx"]) {
      try { if (existsSync(fileURLToPath(candidate))) return next(candidate, context); } catch {}
    }
  }
  return next(specifier, context);
}
`;
register("data:text/javascript," + encodeURIComponent(resolver));
const { mockDb } = await import("../src/lib/data/mock.ts");

const ACTOR = "phamm@esuhsd.org";

const template = (over = {}) => ({
  title: "Poster painting", description: "Paint posters.", location: "Room 803",
  startTime: "15:00", durationMinutes: 120, capacity: 4, hoursValue: 2, bonusHours: 1,
  ...over,
});

test("seed: every opportunity has its own parent event, bonusHours 0, no series", async () => {
  const opps = await mockDb.listOpportunities({ includeHidden: true });
  assert.ok(opps.length >= 8);
  for (const o of opps) {
    assert.ok(o.eventId, `${o.title} has no eventId`);
    assert.equal(o.bonusHours, 0);
    assert.equal(o.seriesId, null);
  }
  // one-to-one wrap, never a merge
  assert.equal(new Set(opps.map((o) => o.eventId)).size, opps.length);
  for (const o of opps) {
    const plan = await mockDb.getEventPlanForOpportunity(o.id);
    assert.equal(plan.event.id, o.eventId);
    assert.equal(plan.event.name, o.title);
    assert.equal(plan.shifts.length, 1);
    assert.equal(plan.series.length, 0);
  }
});

test("createOpportunity: omitted eventId wraps, supplied eventId attaches", async () => {
  const legacy = await mockDb.createOpportunity({
    title: "Legacy quick-add", description: "d", location: "", category: "",
    startsAt: "2026-12-01T23:00:00Z", endsAt: "2026-12-02T01:00:00Z",
    capacity: 3, hoursValue: 2, color: "#2c3e50", status: "open", createdBy: ACTOR,
  });
  assert.ok(legacy.eventId);
  assert.equal(legacy.bonusHours, 0);
  assert.equal(legacy.seriesId, null);
  const wrapped = await mockDb.getEventPlan(legacy.eventId);
  assert.equal(wrapped.shifts.length, 1);
  assert.equal(wrapped.event.defaultLocation, "Room 803"); // empty location -> ASB room

  const second = await mockDb.createOpportunity({
    title: "Second shift", description: "d", location: "Quad", category: "",
    startsAt: "2026-12-03T23:00:00Z", endsAt: "2026-12-04T01:00:00Z",
    capacity: 3, hoursValue: 2, color: "#2c3e50", status: "open", createdBy: ACTOR,
    eventId: legacy.eventId, bonusHours: 1.5,
  });
  assert.equal(second.eventId, legacy.eventId);
  assert.equal(second.bonusHours, 1.5);
  assert.equal((await mockDb.getEventPlan(legacy.eventId)).shifts.length, 2);
  await assert.rejects(() => mockDb.createOpportunity({
    title: "Orphan", description: "d", location: "Quad", category: "",
    startsAt: "2026-12-03T23:00:00Z", endsAt: "2026-12-04T01:00:00Z",
    capacity: 3, hoursValue: 2, color: "#2c3e50", status: "open", createdBy: ACTOR,
    eventId: "ev_does_not_exist",
  }), /no longer exists/);
});

test("createEventPlan: expands the schedule, and a bad schedule leaves NOTHING behind", async () => {
  const before = {
    plans: (await mockDb.listEventPlans({ includeHidden: true })).length,
    shifts: (await mockDb.listOpportunities({ includeHidden: true })).length,
  };
  await assert.rejects(() => mockDb.createEventPlan({
    event: { name: "Doomed", welcomeMessage: "", category: "Events", defaultLocation: "Room 803", color: "#111", createdBy: ACTOR },
    // end before start: rejected by the shared Zod schema
    series: { template: template(), schedule: { kind: "weekly", interval: 1, weekdays: [2], startsOn: "2026-10-06", endsOn: "2026-09-01" } },
    status: "open", actor: ACTOR,
  }));
  const after = {
    plans: (await mockDb.listEventPlans({ includeHidden: true })).length,
    shifts: (await mockDb.listOpportunities({ includeHidden: true })).length,
  };
  assert.deepEqual(after, before, "a rejected plan must not leave a partial event");

  const plan = await mockDb.createEventPlan({
    event: { name: "HOCO poster week", welcomeMessage: "Paint with us.", category: "Events", defaultLocation: "Room 803", color: "#9c36b5", createdBy: ACTOR },
    series: { template: template(), schedule: { kind: "weekly", interval: 1, weekdays: [2], startsOn: "2026-10-05", endsOn: "2026-10-27" } },
    shifts: [{ startsAt: "2026-11-02T23:00:00Z", endsAt: "2026-11-03T01:00:00Z", template: template({ title: "Extra one-off" }) }],
    status: "open", actor: ACTOR,
  });
  assert.equal(plan.series.length, 1);
  assert.equal(plan.shifts.length, 5, "4 Tuesdays + 1 explicit shift");
  assert.equal(plan.shifts.filter((sh) => sh.seriesId === plan.series[0].id).length, 4);
  assert.equal(plan.shifts.filter((sh) => sh.seriesId === null).length, 1);
  for (const sh of plan.shifts) {
    assert.equal(sh.eventId, plan.event.id);
    assert.equal(sh.bonusHours, 1);
  }
});

test("copyEvent: same day-delta for every shift, structure only", async () => {
  const src = await mockDb.createEventPlan({
    event: { name: "Spirit week", welcomeMessage: "", category: "Events", defaultLocation: "Quad", color: "#e8590c", createdBy: ACTOR },
    series: { template: template({ title: "Spirit setup" }), schedule: { kind: "dates", dates: ["2026-10-05", "2026-10-07", "2026-10-09"] } },
    status: "open", actor: ACTOR,
  });
  await mockDb.signUp({ opportunityId: src.shifts[0].id, studentEmail: "atran12@students.esuhsd.org", studentName: "Alex Tran" });
  assert.equal((await mockDb.getEventPlan(src.event.id)).shifts[0].confirmedCount, 1);

  const copy = await mockDb.copyEvent({ eventId: src.event.id, firstDate: "2026-11-16", actor: ACTOR });
  assert.equal(copy.shifts.length, 3);
  assert.equal(copy.event.name, "Spirit week (copy)");
  assert.notEqual(copy.event.id, src.event.id);
  const dates = copy.shifts.map((sh) => new Date(sh.startsAt).toISOString());
  // Mon/Wed/Fri spacing survives; 3pm stays 3pm (PST = 23:00Z in November).
  assert.deepEqual(dates, ["2026-11-16T23:00:00.000Z", "2026-11-18T23:00:00.000Z", "2026-11-20T23:00:00.000Z"]);
  for (const sh of copy.shifts) {
    assert.equal(sh.status, "draft", "a copy is a draft unless told otherwise");
    assert.equal(sh.confirmedCount, 0);
    assert.equal(sh.waitlistCount, 0);
    assert.equal((await mockDb.listSignups(sh.id)).length, 0);
  }
  assert.equal(copy.series.length, 1);
  assert.deepEqual(copy.series[0].schedule.dates, ["2026-11-16", "2026-11-18", "2026-11-20"]);
});

test('updateSeries: "occurrence" detaches, "series" spares the exception', async () => {
  const plan = await mockDb.createEventPlan({
    event: { name: "Workroom Tuesdays", welcomeMessage: "", category: "Workroom", defaultLocation: "Room 803", color: "#2c3e50", createdBy: ACTOR },
    series: { template: template({ title: "Workroom help", capacity: 8 }), schedule: { kind: "weekly", interval: 1, weekdays: [2], startsOn: "2026-10-05", endsOn: "2026-10-27" } },
    status: "open", actor: ACTOR,
  });
  const seriesId = plan.series[0].id;
  const exception = plan.shifts[1];
  const afterOcc = await mockDb.updateSeries({
    seriesId, opportunityId: exception.id, scope: "occurrence",
    template: { capacity: 2, startTime: "16:00" }, actor: ACTOR,
  });
  const detached = afterOcc.shifts.find((sh) => sh.id === exception.id);
  assert.equal(detached.seriesId, null, "the exception is detached from the rule");
  assert.equal(detached.capacity, 2);
  assert.equal(new Date(detached.startsAt).toISOString(), "2026-10-13T23:00:00.000Z"); // 4pm PDT

  const afterAll = await mockDb.updateSeries({
    seriesId, opportunityId: plan.shifts[0].id, scope: "series",
    template: { capacity: 12 }, actor: ACTOR,
  });
  assert.equal(afterAll.shifts.find((sh) => sh.id === exception.id).capacity, 2,
    'a later "all" edit must not undo the deliberate exception');
  assert.equal(afterAll.shifts.filter((sh) => sh.capacity === 12).length, 3);
});

test('updateSeries: "future" splits, and a date with a roster is closed not deleted', async () => {
  const plan = await mockDb.createEventPlan({
    event: { name: "Snack shack", welcomeMessage: "", category: "Athletics", defaultLocation: "Snack Shack", color: "#2f9e44", createdBy: ACTOR },
    series: { template: template({ title: "Snack shack" }), schedule: { kind: "dates", dates: ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"] } },
    status: "open", actor: ACTOR,
  });
  const seriesId = plan.series[0].id;
  await mockDb.signUp({ opportunityId: plan.shifts[3].id, studentEmail: "blee34@students.esuhsd.org", studentName: "Bailey Lee" });

  const after = await mockDb.updateSeries({
    seriesId, opportunityId: plan.shifts[2].id, scope: "future",
    // Oct 19 stays, Oct 26 (which has a roster) drops out, Nov 2 is new.
    schedule: { kind: "dates", dates: ["2026-10-19", "2026-11-02"] },
    template: { capacity: 9 }, actor: ACTOR,
  });
  assert.equal(after.series.length, 2, "the series was split in two");
  const byDate = Object.fromEntries(after.shifts.map((sh) => [sh.startsAt.slice(0, 10), sh]));
  assert.deepEqual(Object.keys(byDate).sort(), ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02"]);
  assert.equal(byDate["2026-10-26"].status, "closed", "the roster date is closed, not deleted");
  assert.equal(byDate["2026-10-26"].seriesId, null);
  assert.equal(byDate["2026-10-26"].confirmedCount, 1, "the roster survived");
  assert.equal(byDate["2026-10-05"].capacity, 4, "the past half keeps the old template");
  assert.equal(byDate["2026-10-19"].capacity, 9);
  assert.equal(byDate["2026-11-02"].capacity, 9);
});

test("setAttendance: awards base + bonus exactly once, however many times it is confirmed", async () => {
  const plan = await mockDb.createEventPlan({
    event: { name: "Bonus night", welcomeMessage: "", category: "Events", defaultLocation: "Gym", color: "#1971c2", createdBy: ACTOR },
    shifts: [{ startsAt: "2026-12-11T23:00:00Z", endsAt: "2026-12-12T01:00:00Z", template: template({ title: "Bonus night", hoursValue: 2, bonusHours: 3 }) }],
    status: "open", actor: ACTOR,
  });
  const email = "gsingh22@students.esuhsd.org";
  const su = await mockDb.signUp({ opportunityId: plan.shifts[0].id, studentEmail: email, studentName: "Gia Singh" });
  const before = (await mockDb.getHours(email)).total;

  await mockDb.setAttendance({ signupId: su.id, attended: true, actor: ACTOR });
  const once = await mockDb.getHours(email);
  assert.equal(once.total - before, 5, "2h base + 3h bonus");
  assert.equal(once.entries.filter((h) => h.signupId === su.id).length, 1);
  assert.equal(once.entries.find((h) => h.signupId === su.id).note, "2h base + 3h bonus");

  await mockDb.setAttendance({ signupId: su.id, attended: true, actor: ACTOR });
  assert.equal((await mockDb.getHours(email)).total - before, 5, "confirming twice must not double-award");

  await mockDb.setAttendance({ signupId: su.id, attended: false, actor: ACTOR });
  assert.equal((await mockDb.getHours(email)).total - before, 0, "un-confirming takes the whole award back");
  await mockDb.setAttendance({ signupId: su.id, attended: true, actor: ACTOR });
  assert.equal((await mockDb.getHours(email)).total - before, 5, "re-confirming re-awards exactly once");
  assert.equal((await mockDb.getHours(email)).entries.filter((h) => h.signupId === su.id).length, 1);

  const audit = (await mockDb.listAudit(20)).find((a) => a.action === "signup.attendance" && a.entityId === su.id);
  assert.match(audit.detail, /\+5h — 2h base \+ 3h bonus/);
});

test("deleteEvent cascades to shifts and signups; earned hours survive unlinked", async () => {
  const plan = await mockDb.createEventPlan({
    event: { name: "Doomed cleanup", welcomeMessage: "", category: "Events", defaultLocation: "Gym", color: "#111", createdBy: ACTOR },
    shifts: [{ startsAt: "2026-12-18T23:00:00Z", endsAt: "2026-12-19T01:00:00Z", template: template({ title: "Doomed cleanup", bonusHours: 0 }) }],
    status: "open", actor: ACTOR,
  });
  const email = "fkim11@students.esuhsd.org";
  const su = await mockDb.signUp({ opportunityId: plan.shifts[0].id, studentEmail: email, studentName: "Felix Kim" });
  await mockDb.setAttendance({ signupId: su.id, attended: true, actor: ACTOR });
  const total = (await mockDb.getHours(email)).total;

  await mockDb.deleteEvent(plan.event.id, ACTOR);
  assert.equal(await mockDb.getEventPlan(plan.event.id), null);
  assert.equal(await mockDb.getOpportunity(plan.shifts[0].id), null);
  assert.equal(await mockDb.getSignup(su.id), null, "signups cascade with the shift");
  const hours = await mockDb.getHours(email);
  assert.equal(hours.total, total, "earned credit is never deleted with the event");
  assert.equal(hours.entries.find((h) => h.signupId === su.id).opportunityId, null, "on delete set null");
});

// ---------------------------------------------------------------------------
// Regression guard for a P0 that Wave 2 found in Wave 1's expander and the
// orchestrator fixed at the Wave 2 gate (src/lib/opportunities/schedule.ts,
// weekly branch).
//
// expandScheduleDates() used to drop the FIRST date of a weekly schedule
// whenever startsOn was itself one of the selected weekdays — "every Tuesday
// from Tuesday Oct 6" produced Oct 13/20/27 and silently lost Oct 6. Cause:
// startOfWeek() returns local MIDNIGHT while civilToDate() anchors every civil
// date at local NOON, so each generated day compared as 12 hours EARLIER than
// the start bound and failed the `>= first` test. The monthly branch already
// re-anchored to noon; the weekly branch now does too.
//
// This one matters more than its size suggests: "every Tuesday starting this
// Tuesday" is the most ordinary thing an organizer types, and because the
// planner preview and the save path call this same function, they agreed with
// each other while both being wrong — the missing date was invisible until a
// test compared against an independently-written expectation.
// ---------------------------------------------------------------------------
test("weekly schedules include startsOn when it is a selected weekday", async () => {
  const { expandScheduleDates } = await import("../src/lib/opportunities/schedule.ts");
  // 2026-10-06 is a Tuesday; weekday 2 is Tuesday.
  assert.deepEqual(
    expandScheduleDates({ kind: "weekly", interval: 1, weekdays: [2], startsOn: "2026-10-06", endsOn: "2026-10-27" }),
    ["2026-10-06", "2026-10-13", "2026-10-20", "2026-10-27"],
  );
  // Multi-weekday form: the start day must not be the only one missing.
  assert.deepEqual(
    expandScheduleDates({ kind: "weekly", interval: 1, weekdays: [2, 4], startsOn: "2026-10-06", endsOn: "2026-10-15" }),
    ["2026-10-06", "2026-10-08", "2026-10-13", "2026-10-15"],
  );
});

// ---------------------------------------------------------------------------
// Parity + correctness guard found at the Wave 2 gate by comparing the two
// backends against each other rather than each against its own author.
//
// copyEvent used to slide a repeat rule's start/end dates while leaving its
// weekday / day-of-month fields alone. That produces a stored rule which
// disagrees with the stored shifts sitting next to it: copying "every Tuesday,
// Oct 6-27" so it starts Thursday Oct 15 moves every shift +9 days onto
// Thursdays, while the slid rule still says weekdays:[Tuesday] and re-expands
// to three Tuesdays where four Thursday shifts exist.
//
// That is not cosmetic. "Edit all occurrences" re-expands the rule, so the
// disagreement would rewrite a live event onto dates nobody signed up for.
// The rule is now stored as the explicit shifted dates the copy actually
// landed on, which is also what the Supabase backend does.
// ---------------------------------------------------------------------------
test("copyEvent: the copied rule and the copied shifts can never disagree", async () => {
  const { expandScheduleDates } = await import("../src/lib/opportunities/schedule.ts");
  const schoolDate = (iso) => new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(iso));

  // 2026-10-06 is a Tuesday. Copying to Thursday 2026-10-15 is +9 days —
  // deliberately NOT a multiple of 7, which is what exposed the bug.
  const plan = await mockDb.createEventPlan({
    event: {
      name: "Copy parity", welcomeMessage: "", category: "Events",
      defaultLocation: "Room 803", color: "#a8571a", createdBy: ACTOR,
    },
    series: {
      template: template(),
      schedule: { kind: "weekly", interval: 1, weekdays: [2], startsOn: "2026-10-06", endsOn: "2026-10-27" },
    },
    status: "open", actor: ACTOR,
  });
  assert.equal(plan.shifts.length, 4);

  const copy = await mockDb.copyEvent({ eventId: plan.event.id, firstDate: "2026-10-15", actor: ACTOR });
  const shiftDates = copy.shifts.map((s) => schoolDate(s.startsAt)).sort();

  // Every shift moved by the same whole-day delta.
  assert.deepEqual(shiftDates, ["2026-10-15", "2026-10-22", "2026-10-29", "2026-11-05"]);

  // The rule stored beside them expands to exactly those same dates. This is
  // the invariant that actually matters — not which schedule kind was chosen.
  assert.equal(copy.series.length, 1);
  assert.deepEqual(expandScheduleDates(copy.series[0].schedule), shiftDates);

  // And a copy still carries no roster.
  for (const shift of copy.shifts) {
    assert.equal((await mockDb.listSignups(shift.id)).length, 0);
  }
});
