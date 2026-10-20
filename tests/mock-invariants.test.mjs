// Wave 4 (Lane Karina) — the invariants tests/mock-events.test.mjs asserted by
// construction but never exercised with a live roster underneath them.
//
// mock-events.test.mjs proves the SHAPE of the parent-event model. This file
// proves the things that only go wrong once students are actually signed up:
// confirmed-vs-waitlist is derived from createdAt order and never stored, a
// cancellation promotes the next student, a scoped edit never silently deletes
// an occupied date, a copy survives a backwards jump across DST, and the
// two backends still expose the same surface.
import { test, mock } from "node:test";
// Fixtures use fixed October-December 2026 dates; freeze the clock before them
// so signUp's "already ended" guard does not time-bomb these tests.
mock.timers.enable({ apis: ["Date"], now: new Date("2026-10-01T12:00:00Z") });
import assert from "node:assert/strict";
import { register } from "node:module";
import { readdirSync, readFileSync } from "node:fs";

// Same resolve hook as mock-events.test.mjs: mock.ts's import chain uses
// extensionless relative specifiers, which Node's ESM resolver will not guess.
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
const { schoolDateOf, schoolTimeOf, expandScheduleDates } =
  await import("../src/lib/opportunities/schedule.ts");

const ACTOR = "phamm@esuhsd.org";
const template = (over = {}) => ({
  title: "Shift", description: "d", location: "Room 803",
  startTime: "15:00", durationMinutes: 120, capacity: 4, hoursValue: 2, bonusHours: 0,
  ...over,
});
const plan = (over) => mockDb.createEventPlan({
  event: { name: "Untitled", welcomeMessage: "", category: "Events", defaultLocation: "Room 803", color: "#111", createdBy: ACTOR },
  status: "open", actor: ACTOR, ...over,
});
const student = (n) => ({ studentEmail: `w4s${n}@students.esuhsd.org`, studentName: `Student ${n}` });

// ===========================================================================
// 1. Capacity and the waitlist — DERIVED, never stored (src/lib/types.ts:45)
// ===========================================================================

test("confirmed vs waitlist is derived from createdAt order and is not a stored field", async () => {
  const p = await plan({
    event: { name: "Waitlist night", welcomeMessage: "", category: "Events", defaultLocation: "Gym", color: "#111", createdBy: ACTOR },
    shifts: [{ startsAt: "2026-10-06T22:00:00Z", endsAt: "2026-10-07T00:00:00Z", template: template({ capacity: 2 }) }],
  });
  const shift = p.shifts[0].id;
  const su = [];
  for (let i = 1; i <= 4; i += 1) su.push(await mockDb.signUp({ opportunityId: shift, ...student(i) }));

  assert.deepEqual(su.map((x) => x.slot), ["confirmed", "confirmed", "waitlist", "waitlist"]);
  assert.deepEqual(su.map((x) => x.position), [1, 2, 1, 2], "waitlist positions restart at 1");

  // The persisted row carries no slot/position at all. If either ever became a
  // stored column, a cancellation would leave it stale and the promotion below
  // would stop happening.
  const raw = await mockDb.getSignup(su[0].id);
  assert.equal("slot" in raw, false, "slot must be derived, never stored");
  assert.equal("position" in raw, false, "position must be derived, never stored");

  const counted = await mockDb.getOpportunity(shift);
  assert.equal(counted.confirmedCount, 2);
  assert.equal(counted.waitlistCount, 2);
  assert.equal(counted.spotsLeft, 0);
});

test("cancelling a confirmed spot promotes the FIRST waitlisted student, in order", async () => {
  const p = await plan({
    event: { name: "Promotion", welcomeMessage: "", category: "Events", defaultLocation: "Gym", color: "#111", createdBy: ACTOR },
    shifts: [{ startsAt: "2026-10-13T22:00:00Z", endsAt: "2026-10-14T00:00:00Z", template: template({ capacity: 2 }) }],
  });
  const shift = p.shifts[0].id;
  const su = [];
  for (let i = 11; i <= 14; i += 1) su.push(await mockDb.signUp({ opportunityId: shift, ...student(i) }));

  await mockDb.cancelSignup({ signupId: su[0].id, actor: student(11).studentEmail });

  const after = await mockDb.listSignups(shift);
  assert.equal(after.length, 3, "a cancelled signup leaves the active roster");
  assert.deepEqual(after.map((x) => x.studentEmail), [
    student(12).studentEmail, student(13).studentEmail, student(14).studentEmail,
  ]);
  assert.deepEqual(after.map((x) => x.slot), ["confirmed", "confirmed", "waitlist"],
    "student 13 — the FIRST waitlisted — is the one promoted, not the last");
  assert.equal(after[2].position, 1);
  const counted = await mockDb.getOpportunity(shift);
  assert.equal(counted.confirmedCount, 2);
  assert.equal(counted.spotsLeft, 0);

  // Re-joining after cancelling goes to the BACK of the queue, not back to the
  // old position — otherwise cancelling would be a way to jump the line.
  const rejoin = await mockDb.signUp({ opportunityId: shift, ...student(11) });
  assert.equal(rejoin.slot, "waitlist");
  assert.equal(rejoin.position, 2);
});

test("the duplicate-signup guard is idempotent, not an error, and never consumes a second seat", async () => {
  const p = await plan({
    event: { name: "Dupes", welcomeMessage: "", category: "Events", defaultLocation: "Gym", color: "#111", createdBy: ACTOR },
    shifts: [{ startsAt: "2026-10-20T22:00:00Z", endsAt: "2026-10-21T00:00:00Z", template: template({ capacity: 2 }) }],
  });
  const shift = p.shifts[0].id;
  const first = await mockDb.signUp({ opportunityId: shift, ...student(21) });
  const again = await mockDb.signUp({ opportunityId: shift, ...student(21) });
  const third = await mockDb.signUp({ opportunityId: shift, ...student(21) });
  assert.equal(again.id, first.id, "a repeat click returns the SAME signup");
  assert.equal(third.id, first.id);
  const counted = await mockDb.getOpportunity(shift);
  assert.equal(counted.confirmedCount, 1, "one student, one seat, however many clicks");
  assert.equal(counted.spotsLeft, 1);
  assert.equal((await mockDb.listSignups(shift)).length, 1);
});

test("signup and cancellation guards: not yours, not open, already ended, does not exist", async () => {
  const p = await plan({
    event: { name: "Guards", welcomeMessage: "", category: "Events", defaultLocation: "Gym", color: "#111", createdBy: ACTOR },
    shifts: [{ startsAt: "2026-10-27T22:00:00Z", endsAt: "2026-10-28T00:00:00Z", template: template({ capacity: 1 }) }],
  });
  const shift = p.shifts[0].id;
  const mine = await mockDb.signUp({ opportunityId: shift, ...student(31) });

  await assert.rejects(() => mockDb.signUp({ opportunityId: "op_nope", ...student(32) }), /no longer exists/);
  await assert.rejects(
    () => mockDb.cancelSignup({ signupId: mine.id, actor: student(99).studentEmail }),
    /isn't yours to cancel/,
    "signup ids are enumerable, so ownership has to be checked at the data layer",
  );
  // Staff may cancel anyone's.
  await mockDb.cancelSignup({ signupId: mine.id, actor: ACTOR, asAdmin: true, reason: "no-show" });
  assert.equal((await mockDb.getSignup(mine.id)).state, "removed_admin");

  // A shift that already ended cannot be joined even while status is "open".
  const past = await mockDb.createOpportunity({
    title: "Last year", description: "d", location: "Gym", category: "",
    startsAt: "2025-10-01T22:00:00Z", endsAt: "2025-10-02T00:00:00Z",
    capacity: 5, hoursValue: 2, color: "#111", status: "open", createdBy: ACTOR,
  });
  await assert.rejects(() => mockDb.signUp({ opportunityId: past.id, ...student(33) }), /already ended/);
});

test("a waitlisted student can never be marked attended", async () => {
  const p = await plan({
    event: { name: "No credit for the queue", welcomeMessage: "", category: "Events", defaultLocation: "Gym", color: "#111", createdBy: ACTOR },
    shifts: [{ startsAt: "2026-11-03T23:00:00Z", endsAt: "2026-11-04T01:00:00Z", template: template({ capacity: 1, hoursValue: 3, bonusHours: 1 }) }],
  });
  const shift = p.shifts[0].id;
  await mockDb.signUp({ opportunityId: shift, ...student(41) });
  const queued = await mockDb.signUp({ opportunityId: shift, ...student(42) });
  assert.equal(queued.slot, "waitlist");
  await assert.rejects(
    () => mockDb.setAttendance({ signupId: queued.id, attended: true, actor: ACTOR }),
    /on the waitlist/,
  );
  assert.equal((await mockDb.getHours(student(42).studentEmail)).total, 0, "no hours leaked to the queue");
});

// ===========================================================================
// 2. Edit scopes against a LIVE roster
// ===========================================================================

test('scoped edits never silently delete an occurrence that has active signups', async () => {
  const p = await plan({
    event: { name: "Live roster edits", welcomeMessage: "", category: "Events", defaultLocation: "Room 803", color: "#111", createdBy: ACTOR },
    series: { template: template({ capacity: 6 }), schedule: { kind: "dates", dates: ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"] } },
  });
  const seriesId = p.series[0].id;
  const rostered = await Promise.all(p.shifts.map((sh, i) =>
    mockDb.signUp({ opportunityId: sh.id, ...student(50 + i) })));
  assert.deepEqual(rostered.map((r) => r.slot), ["confirmed", "confirmed", "confirmed", "confirmed"]);

  // --- occurrence scope: detaches one date, roster untouched.
  const occ = await mockDb.updateSeries({
    seriesId, opportunityId: p.shifts[1].id, scope: "occurrence",
    template: { capacity: 2, startTime: "16:00" }, actor: ACTOR,
  });
  const detached = occ.shifts.find((sh) => sh.id === p.shifts[1].id);
  assert.equal(detached.seriesId, null);
  assert.equal(detached.confirmedCount, 1, "the roster came with the exception");
  assert.equal((await mockDb.getSignup(rostered[1].id)).state, "active");
  assert.equal(schoolDateOf(detached.startsAt), "2026-10-12", "an occurrence edit did not move the date");

  // --- series scope, dropping a date that has a roster on it.
  const dropped = await mockDb.updateSeries({
    seriesId, opportunityId: p.shifts[0].id, scope: "series",
    // Oct 19 and Oct 26 both carry a roster; Oct 26 is dropped, Nov 9 is new.
    schedule: { kind: "dates", dates: ["2026-10-05", "2026-10-19", "2026-11-09"] },
    actor: ACTOR,
  });
  const byDate = Object.fromEntries(dropped.shifts.map((sh) => [schoolDateOf(sh.startsAt), sh]));
  assert.ok(byDate["2026-10-26"], "a date with signups on it must survive a series-scope drop");
  assert.equal(byDate["2026-10-26"].status, "closed", "cancel-and-report, not delete");
  assert.equal(byDate["2026-10-26"].seriesId, null, "and it is detached so a later edit cannot re-drop it");
  assert.equal(byDate["2026-10-26"].confirmedCount, 1);
  assert.ok(byDate["2026-11-09"], "the newly added date exists");

  // Every original signup is still active and still points at a real shift.
  for (const r of rostered) {
    const still = await mockDb.getSignup(r.id);
    assert.equal(still.state, "active", `signup ${r.id} was silently destroyed`);
    assert.ok(await mockDb.getOpportunity(still.opportunityId), "its shift still exists");
  }
  // Nobody's earned-hours history was touched either.
  for (let i = 0; i < 4; i += 1) {
    assert.equal((await mockDb.getHours(student(50 + i).studentEmail)).total, 0);
  }
});

test('an empty-roster date IS deleted by a series-scope drop — the roster is what protects it', async () => {
  // The contrast case for the test above: without a roster there is nothing to
  // report to, so the date is simply removed. If both branches behaved the
  // same, "closed not deleted" would be a coincidence rather than a rule.
  const p = await plan({
    event: { name: "Empty drop", welcomeMessage: "", category: "Events", defaultLocation: "Room 803", color: "#111", createdBy: ACTOR },
    series: { template: template(), schedule: { kind: "dates", dates: ["2026-10-05", "2026-10-12", "2026-10-19"] } },
  });
  const after = await mockDb.updateSeries({
    seriesId: p.series[0].id, opportunityId: p.shifts[0].id, scope: "series",
    schedule: { kind: "dates", dates: ["2026-10-05", "2026-10-19"] }, actor: ACTOR,
  });
  assert.deepEqual(after.shifts.map((sh) => schoolDateOf(sh.startsAt)).sort(), ["2026-10-05", "2026-10-19"]);
});

// ===========================================================================
// 3. copyEvent — DST-crossing deltas and multi-series sources
// ===========================================================================

test("copyEvent backwards across a DST boundary keeps every shift at 3pm school time", async () => {
  // The existing copy tests all move an event FORWARD out of PDT into PST.
  // This one moves it BACKWARD, from November (PST) into October (PDT), which
  // is the same arithmetic with the opposite sign and a different offset on
  // each side. A copy is also how an organiser reruns last month's event.
  const p = await plan({
    event: { name: "Backwards copy", welcomeMessage: "", category: "Events", defaultLocation: "Quad", color: "#111", createdBy: ACTOR },
    series: { template: template(), schedule: { kind: "dates", dates: ["2026-11-16", "2026-11-18", "2026-11-20"] } },
  });
  assert.deepEqual(p.shifts.map((sh) => schoolDateOf(sh.startsAt)),
    ["2026-11-16", "2026-11-18", "2026-11-20"]);
  for (const sh of p.shifts) assert.equal(schoolTimeOf(sh.startsAt), "15:00");

  const copy = await mockDb.copyEvent({ eventId: p.event.id, firstDate: "2026-10-05", actor: ACTOR });
  const dates = copy.shifts.map((sh) => schoolDateOf(sh.startsAt)).sort();
  assert.deepEqual(dates, ["2026-10-05", "2026-10-07", "2026-10-09"], "one negative delta, spacing preserved");
  for (const sh of copy.shifts) {
    assert.equal(schoolTimeOf(sh.startsAt), "15:00", "3pm PST copied back into PDT is still 3pm");
    assert.equal(sh.status, "draft");
  }
  // The offset really did change, so this was not a no-op.
  assert.notEqual(new Date(p.shifts[0].startsAt).getUTCHours(), new Date(copy.shifts[0].startsAt).getUTCHours());
  assert.deepEqual(expandScheduleDates(copy.series[0].schedule), dates, "rule and shifts still agree");
});

test("copyEvent on an event with MULTIPLE series copies each rule to its own shifts", async () => {
  // A second series is created the only way the public API allows: a "future"
  // scope edit splits one series in two. Copying that event has to keep each
  // half's rule pointing at that half's shifts — a single shared or crossed
  // series id would make a later "edit all occurrences" rewrite the wrong dates.
  const p = await plan({
    event: { name: "Two rules", welcomeMessage: "", category: "Events", defaultLocation: "Room 803", color: "#111", createdBy: ACTOR },
    series: { template: template(), schedule: { kind: "dates", dates: ["2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26"] } },
  });
  const split = await mockDb.updateSeries({
    seriesId: p.series[0].id, opportunityId: p.shifts[2].id, scope: "future",
    schedule: { kind: "dates", dates: ["2026-10-19", "2026-10-26"] },
    template: { capacity: 9 }, actor: ACTOR,
  });
  assert.equal(split.series.length, 2, "precondition: the source event now has two series");

  const copy = await mockDb.copyEvent({ eventId: p.event.id, firstDate: "2026-12-07", actor: ACTOR });
  assert.equal(copy.series.length, 2, "both rules were copied");
  const copiedIds = new Set(copy.series.map((sr) => sr.id));
  const sourceIds = new Set(split.series.map((sr) => sr.id));
  for (const sr of copy.series) {
    assert.equal(sr.eventId, copy.event.id);
    assert.equal(sourceIds.has(sr.id), false, "a copied series must get a fresh id");
  }
  assert.equal(copiedIds.size, 2, "and the two copies must not collapse into one id");

  // Each copied rule expands to exactly the dates of the shifts that carry its
  // id — the invariant the Wave 2 gate found broken, now checked per-series.
  for (const sr of copy.series) {
    const own = copy.shifts.filter((sh) => sh.seriesId === sr.id).map((sh) => schoolDateOf(sh.startsAt)).sort();
    assert.ok(own.length > 0, "a copied series owns at least one shift");
    assert.deepEqual(expandScheduleDates(sr.schedule), own);
  }
  assert.equal(copy.shifts.length, 4);
  assert.equal(copy.shifts.filter((sh) => sh.seriesId === null).length, 0, "no shift was orphaned by the copy");
  // The whole event moved by ONE delta (Oct 5 -> Dec 7 is +63 days).
  assert.deepEqual(copy.shifts.map((sh) => schoolDateOf(sh.startsAt)).sort(),
    ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  // Capacity difference between the two halves survives the copy.
  assert.deepEqual(copy.shifts.map((sh) => sh.capacity).sort((a, b) => a - b), [4, 4, 9, 9]);
});

// ===========================================================================
// 4. Legacy API compatibility — a wrapped shift is a REAL shift
// ===========================================================================

test("createOpportunity with no eventId produces a fully sign-up-able shift", async () => {
  // mock-events.test.mjs proves the wrapper event exists. This proves the
  // wrapped shift behaves like any other: it takes signups, honours capacity,
  // and awards credit. Gatsby's create_event action goes down this path.
  const legacy = await mockDb.createOpportunity({
    title: "Gatsby quick-add", description: "d", location: "", category: "",
    startsAt: "2026-11-10T23:00:00Z", endsAt: "2026-11-11T01:00:00Z",
    capacity: 1, hoursValue: 2.5, color: "#111", status: "open", createdBy: ACTOR,
  });
  assert.equal(legacy.bonusHours, 0, "legacy rows carry no bonus");
  assert.equal(legacy.seriesId, null, "and no rule, so they are editable only as themselves");

  const a = await mockDb.signUp({ opportunityId: legacy.id, ...student(61) });
  const b = await mockDb.signUp({ opportunityId: legacy.id, ...student(62) });
  assert.equal(a.slot, "confirmed");
  assert.equal(b.slot, "waitlist", "capacity is enforced on a wrapped shift like any other");

  await mockDb.setAttendance({ signupId: a.id, attended: true, actor: ACTOR });
  const hours = await mockDb.getHours(student(61).studentEmail);
  assert.equal(hours.total, 2.5, "base only — no phantom bonus on the legacy path");
  assert.equal(hours.entries.filter((h) => h.signupId === a.id).length, 1);

  // And it appears through the event-shaped read as a one-shift plan.
  const wrapped = await mockDb.getEventPlanForOpportunity(legacy.id);
  assert.equal(wrapped.shifts.length, 1);
  assert.equal(wrapped.series.length, 0);
  assert.equal(wrapped.event.id, legacy.eventId);
});

// ===========================================================================
// 5. Audit detail email -> name rewrite (src/app/admin/page.tsx:32-36)
// ===========================================================================

// humanizeAuditDetail and EMAIL_PATTERN are module-private inside a Next.js
// page component that imports `db`, JSX and next/* — it cannot be imported
// from `node --test`, and the brief forbids exporting it. So this tests the
// PRECONDITION instead: the rewrite only does anything if audit details
// actually contain email addresses. Wave 3 could not screenshot it because the
// seed had none; this checks whether ANY code path writes one.
test("audit details: does any code path put an email where the dashboard rewrites it?", async () => {
  const EMAILISH = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
  const p = await plan({
    event: { name: "Audit surface", welcomeMessage: "", category: "Events", defaultLocation: "Gym", color: "#111", createdBy: ACTOR },
    shifts: [{ startsAt: "2026-11-24T23:00:00Z", endsAt: "2026-11-25T01:00:00Z", template: template({ capacity: 1 }) }],
  });
  const su = await mockDb.signUp({ opportunityId: p.shifts[0].id, ...student(71) });
  await mockDb.setAttendance({ signupId: su.id, attended: true, actor: ACTOR });
  await mockDb.cancelSignup({ signupId: su.id, actor: ACTOR, asAdmin: true, reason: "test" });
  try {
    await mockDb.createHoursRequest({
      studentEmail: student(71).studentEmail, studentName: "Student 71",
      hours: 1, justification: "Cleaned the quad after the rally.",
    });
  } catch { /* shape of this input is not what this test is about */ }

  const audit = await mockDb.listAudit(200);
  assert.ok(audit.length > 0);
  // Every ACTOR is an email address — that column is rendered raw by the
  // dashboard, which is where a student's address is actually exposed.
  assert.ok(audit.every((a) => EMAILISH.test(a.actor)), "audit.actor is always an email");
  // Documented observation, not a pass/fail: the detail strings are written
  // with student NAMES, so the rewrite has nothing to act on. Asserting the
  // count keeps this honest if a future code path starts writing emails.
  const withEmail = audit.filter((a) => EMAILISH.test(a.detail));
  assert.equal(withEmail.length, 0,
    `mock writes names, not emails, into audit.detail — humanizeAuditDetail is a no-op here. Found: ${JSON.stringify(withEmail.map((a) => a.detail))}`);
});

// ===========================================================================
// 6. Mock / Supabase contract parity — STRUCTURAL ONLY, no database
// ===========================================================================

// No credentials, so nothing connects. This compares the two exported objects
// as values where they can be imported, and falls back to parsing the two
// source files if importing the Supabase module is not possible in this
// environment. Either way it answers one question: can a caller written
// against one backend call the other?
const parity = await (async () => {
  try {
    const { supabaseDb } = await import("../src/lib/data/supabase.ts");
    return { how: "imported", mock: mockDb, supa: supabaseDb };
  } catch (err) {
    const names = (file) => {
      const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
      const body = file.endsWith("supabase.ts")
        ? readdirSync(new URL("../src/lib/data/supabase/", import.meta.url)).map((f) => read(`../src/lib/data/supabase/${f}`)).filter((t) => t.includes("> = {")).map((t) => t.slice(t.indexOf("> = {"))).join("\n")
        : read(file).slice(read(file).indexOf("DataAPI = {"));
      return [...body.matchAll(/^  (?:async )?([a-zA-Z][\w]*)\s*\(/gm)].map((m) => m[1]);
    };
    return { how: `parsed source (${err.message})`, mockNames: names("../src/lib/data/mock.ts"), supaNames: names("../src/lib/data/supabase.ts") };
  }
})();

// Neither backend may have a method the other lacks. This list is empty and
// should stay that way.
//
// It used to hold `getEventsByIds`, a narrow read that lived only on Supabase
// and that the Gatsby opportunities route discovered at runtime by casting
// `db` through a Partial. That worked, but it degraded silently in exactly the
// way you cannot see: rename the method and every caller quietly falls back to
// the slow full-plan read, with nothing failing and no type error. It is on
// DataAPI now and implemented by both backends, so the compiler enforces what
// this test can only observe.
//
// If something lands here again, that is the argument to have — a
// backend-specific method means callers must feature-detect, and a
// feature-detected fast path is one rename away from being dead code.
const KNOWN_SUPABASE_ONLY = [];

test("mockDb and supabaseDb implement exactly the same method set", () => {
  const mockNames = parity.mock ? Object.keys(parity.mock).sort() : parity.mockNames.sort();
  const supaNames = parity.supa ? Object.keys(parity.supa).sort() : parity.supaNames.sort();
  assert.ok(mockNames.length > 40, `only found ${mockNames.length} methods (${parity.how})`);
  const onlyMock = mockNames.filter((n) => !supaNames.includes(n));
  const onlySupa = supaNames.filter((n) => !mockNames.includes(n));
  assert.deepEqual(onlyMock, [],
    "a method the mock has and Supabase does not is a straight production break");
  assert.deepEqual(onlySupa, KNOWN_SUPABASE_ONLY,
    "a Supabase-only method forces callers to feature-detect; put it on DataAPI instead");
  // The narrow event read specifically: both sides, or the cached public board
  // and the Gatsby read route quietly go back to over-fetching.
  assert.ok(mockNames.includes("getEventsByIds"), "mock is missing getEventsByIds");
  assert.ok(supaNames.includes("getEventsByIds"), "supabase is missing getEventsByIds");
});

test("mockDb and supabaseDb declare the same arity for every method", { skip: !parity.mock }, () => {
  const diffs = Object.keys(parity.mock)
    .filter((n) => typeof parity.mock[n] === "function" && typeof parity.supa[n] === "function")
    .map((n) => [n, parity.mock[n].length, parity.supa[n]?.length])
    .filter(([, a, b]) => a !== b);
  // Arity is a weak but real signal: a method that takes an options bag on one
  // backend and positional args on the other is a caller-visible divergence.
  assert.deepEqual(diffs, [], "name, mock arity, supabase arity");
});

// ---------------------------------------------------------------------------
// The public board's shape, pinned.
//
// The board used to read event names OUTSIDE its cache, per request, with a
// listEventPlans() that pulls every event, every series, every shift and a
// bulk signup count in order to read a few strings. It was guarded by "only
// when some event has 2+ shifts on the board", which sounds rare and is in
// fact the normal case the moment anyone schedules a repeating event.
//
// getEventsByIds is the narrow replacement. These assert the two properties
// that make the fix worth having and keep it from rotting: it does not
// over-fetch, and it never invents an event that does not exist.
// ---------------------------------------------------------------------------
test("getEventsByIds returns only what was asked for, and skips unknown ids", async () => {
  const plans = await mockDb.listEventPlans({ includeHidden: true });
  assert.ok(plans.length >= 3, "need a few events seeded to make this meaningful");

  const wanted = plans.slice(0, 2).map((p) => p.event.id);
  const got = await mockDb.getEventsByIds(wanted);
  assert.deepEqual(got.map((e) => e.id).sort(), [...wanted].sort(),
    "asked for two events, must get exactly those two — not the whole table");

  // Unknown ids are skipped rather than returned as holes, so a caller
  // building a lookup map never has to filter nulls out of it.
  const mixed = await mockDb.getEventsByIds([wanted[0], "ev_does_not_exist"]);
  assert.deepEqual(mixed.map((e) => e.id), [wanted[0]]);

  // Duplicates collapse; an empty request costs nothing and touches nothing.
  assert.equal((await mockDb.getEventsByIds([wanted[0], wanted[0]])).length, 1);
  assert.deepEqual(await mockDb.getEventsByIds([]), []);

  // Every returned event carries a usable display name — the entire reason
  // the board calls this at all.
  for (const e of got) assert.ok(e.name && e.name.length > 0, "event has no name");
});

test("only multi-shift events get looked up; single-shift ones short-circuit", async () => {
  // Builds its own multi-date event instead of relying on the seed. The seed
  // has NO multi-shift event — every seeded row is a single-shift legacy wrap —
  // and an earlier version of this test passed only because other tests in this
  // file had left events behind in the shared in-memory store. A test that
  // depends on its neighbours running first is not a test.
  const plan = await mockDb.createEventPlan({
    event: {
      name: "Board grouping probe", welcomeMessage: "", category: "Events",
      defaultLocation: "Room 803", color: "#a8571a", createdBy: ACTOR,
    },
    series: {
      template: template(),
      schedule: { kind: "dates", dates: ["2026-10-05", "2026-10-06", "2026-10-07"] },
    },
    status: "open", actor: ACTOR,
  });
  assert.equal(plan.shifts.length, 3);

  const opportunities = await mockDb.listOpportunities();
  const perEvent = new Map();
  for (const o of opportunities) perEvent.set(o.eventId, (perEvent.get(o.eventId) ?? 0) + 1);

  const multi = [...perEvent].filter(([, n]) => n > 1).map(([id]) => id);
  const single = [...perEvent].filter(([, n]) => n === 1).map(([id]) => id);

  assert.ok(multi.includes(plan.event.id), "the event just created should need a name");
  assert.ok(single.length > 0, "the seed's single-shift legacy events should still be single");
  assert.ok(!single.includes(plan.event.id));

  // Only the multi-shift ids are ever passed to the narrow read, and each one
  // resolves. The single-shift majority is never looked up at all — that
  // short-circuit is what keeps a board of legacy rows free of event queries.
  const events = await mockDb.getEventsByIds(multi);
  assert.equal(events.length, multi.length);
  assert.ok(events.some((e) => e.name === "Board grouping probe"));
});
