/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
// Wave 4 (Lane Karina) — recurrence edge cases beyond tests/recurrence.test.mjs.
//
// The 7 tests in that file cover the happy paths and both DST transitions for a
// 3pm start. This file covers the edges that only bite once a real school year
// is loaded in: a shift whose DURATION spans a clock change, wall-clock times
// that do not exist or happen twice, monthly ordinals in a five-Tuesday month,
// the exact 365-day cap boundary, interval > 1 on every kind, and schedules
// that legitimately produce nothing at all.
//
// Pure module, no database: Node strips the TypeScript natively.
import { test } from "vitest";
import assert from "node:assert/strict";

import {
  expandSchedule, expandScheduleDates, opportunityScheduleSchema,
  schoolWallClockToInstant, schoolTimeOf, schoolDateOf,
} from "@/lib/opportunities/schedule.ts";

const on = (date) => ({ kind: "dates", dates: [date] });

// ---------------------------------------------------------------------------
// DST, in the direction the existing tests do NOT cover.
//
// recurrence.test.mjs proves that a 3pm START stays 3pm across both
// transitions. It never crosses a transition INSIDE a shift, and the module's
// own contract says endsAt is startsAt plus the duration in ELAPSED time, not
// wall-clock time. A four-hour shift is four hours of work even on the weekend
// the clocks move — which means its wall-clock end time is deliberately NOT
// start + 4h on those two nights. If someone "fixes" that to wall-clock
// arithmetic, students get credited for the wrong number of hours twice a year.
// ---------------------------------------------------------------------------

test("a shift whose duration spans spring-forward is four ELAPSED hours, not four wall-clock hours", () => {
  const [slot] = expandSchedule(on("2026-03-07"), { startTime: "23:00", durationMinutes: 240 });
  assert.equal(slot.startsAt, "2026-03-08T07:00:00.000Z"); // 11pm PST
  assert.equal(slot.endsAt, "2026-03-08T11:00:00.000Z"); // exactly +4h of real time
  assert.equal(schoolTimeOf(slot.startsAt), "23:00");
  // The clock jumped 2am -> 3am inside the shift, so the wall clock shows 5
  // hours elapsed where only 4 were worked.
  assert.equal(schoolTimeOf(slot.endsAt), "04:00");
  assert.equal(new Date(slot.endsAt) - new Date(slot.startsAt), 4 * 3600_000);
});

test("a shift whose duration spans fall-back is also four ELAPSED hours", () => {
  const [slot] = expandSchedule(on("2025-11-01"), { startTime: "23:00", durationMinutes: 240 });
  assert.equal(slot.startsAt, "2025-11-02T06:00:00.000Z"); // 11pm PDT
  assert.equal(slot.endsAt, "2025-11-02T10:00:00.000Z");
  assert.equal(schoolTimeOf(slot.startsAt), "23:00");
  // 1am happened twice, so the wall clock shows only 3 hours for 4 worked.
  assert.equal(schoolTimeOf(slot.endsAt), "02:00");
  assert.equal(new Date(slot.endsAt) - new Date(slot.startsAt), 4 * 3600_000);
});

test("an AMBIGUOUS wall clock time resolves to the first, still-daylight occurrence", () => {
  // 2025-11-02 01:30 happens twice. The module documents "the first,
  // still-daylight-time occurrence" — 08:30Z (PDT), not 09:30Z (PST).
  const instant = schoolWallClockToInstant("2025-11-02", "01:30");
  assert.equal(instant.toISOString(), "2025-11-02T08:30:00.000Z");
  assert.equal(schoolTimeOf(instant), "01:30");
  assert.equal(schoolDateOf(instant), "2025-11-02");
});

test("a NON-EXISTENT wall clock time resolves forward by the DST gap", () => {
  const instant = schoolWallClockToInstant("2026-03-08", "02:30");
  assert.equal(instant.toISOString(), "2026-03-08T10:30:00.000Z");
  assert.equal(schoolDateOf(instant), "2026-03-08");
  assert.equal(schoolTimeOf(instant), "03:30");
});

test("wall-clock conversion rejects impossible dates and malformed times", () => {
  assert.throws(
    () => schoolWallClockToInstant("2026-02-30", "15:00"),
    /real calendar date/,
  );
  assert.throws(
    () => schoolWallClockToInstant("2026-01-01", "24:00"),
    /24-hour time/,
  );
});

test("civil-date validation does not depend on the machine timezone", () => {
  const original = process.env.TZ;
  try {
    // Samoa skipped this entire local day. The school did not, so a host in
    // Samoa must still accept it as a real America/Los_Angeles civil date.
    process.env.TZ = "Pacific/Apia";
    assert.deepEqual(
      expandScheduleDates({ kind: "dates", dates: ["2011-12-30"] }),
      ["2011-12-30"],
    );
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

// ---------------------------------------------------------------------------
// Monthly ordinals
// ---------------------------------------------------------------------------

test("monthly weekday: a fifth Tuesday is not addressable, and 4th != last in a five-Tuesday month", () => {
  // September 2026 has FIVE Tuesdays: 1, 8, 15, 22, 29.
  const fourth = { kind: "monthly", mode: "weekday_of_month", interval: 1, ordinal: 4, weekday: 2, startsOn: "2026-09-01", endsOn: "2026-09-30" };
  const last = { ...fourth, ordinal: -1 };
  assert.deepEqual(expandScheduleDates(fourth), ["2026-09-22"]);
  assert.deepEqual(expandScheduleDates(last), ["2026-09-29"], "'last' must not collapse onto the 4th");

  // February 2026 has only FOUR Tuesdays: 3, 10, 17, 24 — 4th and last agree.
  const feb = { startsOn: "2026-02-01", endsOn: "2026-02-28" };
  assert.deepEqual(expandScheduleDates({ ...fourth, ...feb }), ["2026-02-24"]);
  assert.deepEqual(expandScheduleDates({ ...last, ...feb }), ["2026-02-24"]);

  // "5th Tuesday" is rejected at the schema boundary rather than silently
  // falling back to the 4th or to the last.
  assert.equal(opportunityScheduleSchema.safeParse({ ...fourth, ordinal: 5 }).success, false);
  assert.equal(opportunityScheduleSchema.safeParse({ ...fourth, ordinal: 0 }).success, false);
});

test("monthly weekday: months with no matching ordinal are skipped, not shifted into the next month", () => {
  // 5 Mondays exist only in some months; ask for the 4th Monday across a run
  // that includes February, which is the shortest possible month.
  assert.deepEqual(
    expandScheduleDates({
      kind: "monthly", mode: "weekday_of_month", interval: 1, ordinal: 4, weekday: 1,
      startsOn: "2026-01-01", endsOn: "2026-04-30",
    }),
    ["2026-01-26", "2026-02-23", "2026-03-23", "2026-04-27"],
  );
});

// ---------------------------------------------------------------------------
// The 365-day cap, exactly at and just over
// ---------------------------------------------------------------------------

test("the one-school-year cap accepts a span of exactly 365 days and rejects 366", () => {
  const daily = (endsOn) => ({ kind: "daily", interval: 1, startsOn: "2026-01-01", endsOn });
  assert.equal(opportunityScheduleSchema.safeParse(daily("2027-01-01")).success, true, "365 days is legal");
  assert.equal(opportunityScheduleSchema.safeParse(daily("2027-01-02")).success, false, "366 days is not");

  // At the boundary the densest possible schedule still expands in full — the
  // MAX_OCCURRENCES loop guard must not silently truncate the last day.
  const dates = expandScheduleDates(daily("2027-01-01"));
  assert.equal(dates.length, 366, "365 days inclusive of both ends is 366 dates");
  assert.equal(dates[0], "2026-01-01");
  assert.equal(dates[365], "2027-01-01");

  // The manual-dates kind carries the same cap, measured min-to-max.
  assert.equal(opportunityScheduleSchema.safeParse({ kind: "dates", dates: ["2026-01-01", "2027-01-01"] }).success, true);
  assert.equal(opportunityScheduleSchema.safeParse({ kind: "dates", dates: ["2027-01-02", "2026-01-01"] }).success, false);
});

// ---------------------------------------------------------------------------
// interval > 1 on every kind
// ---------------------------------------------------------------------------

test("interval > 1: daily counts days, monthly counts months", () => {
  assert.deepEqual(
    expandScheduleDates({ kind: "daily", interval: 3, startsOn: "2026-09-01", endsOn: "2026-09-10" }),
    ["2026-09-01", "2026-09-04", "2026-09-07", "2026-09-10"],
  );
  assert.deepEqual(
    expandScheduleDates({
      kind: "monthly", mode: "day_of_month", interval: 2, dayOfMonth: 15,
      startsOn: "2026-01-15", endsOn: "2026-07-31",
    }),
    ["2026-01-15", "2026-03-15", "2026-05-15", "2026-07-15"],
  );
});

test("interval > 1 weekly still includes startsOn when it is a selected weekday", () => {
  // The Wave 2 P0 was found at interval 1. It has to hold at interval 2 as
  // well, because the fix works by re-anchoring the week start and a wrong
  // anchor is exactly what an interval multiplies.
  assert.deepEqual(
    expandScheduleDates({ kind: "weekly", interval: 2, weekdays: [2], startsOn: "2026-09-01", endsOn: "2026-09-30" }),
    ["2026-09-01", "2026-09-15", "2026-09-29"],
  );
});

test("weekly interval counts WHOLE CALENDAR WEEKS from the start week's Sunday", () => {
  // Documented consequence, asserted so nobody "fixes" it by accident: the
  // anchor is the Sunday of the start week, so "every 3 weeks on Monday from
  // Tue Sep 1" skips Mon Aug 31 (before startsOn) and lands three weeks later.
  assert.deepEqual(
    expandScheduleDates({ kind: "weekly", interval: 3, weekdays: [1], startsOn: "2026-09-01", endsOn: "2026-10-31" }),
    ["2026-09-21", "2026-10-12"],
  );
});

// ---------------------------------------------------------------------------
// Empty result sets
// ---------------------------------------------------------------------------

test("a schedule that matches nothing returns an empty list rather than throwing or guessing", () => {
  // Saturdays inside a Mon-Wed window.
  assert.deepEqual(
    expandScheduleDates({ kind: "weekly", interval: 1, weekdays: [6], startsOn: "2026-10-05", endsOn: "2026-10-07" }),
    [],
  );
  // The 31st of February.
  assert.deepEqual(
    expandScheduleDates({
      kind: "monthly", mode: "day_of_month", interval: 1, dayOfMonth: 31,
      startsOn: "2026-02-01", endsOn: "2026-02-28",
    }),
    [],
  );
  // A monthly ordinal whose month is entirely outside the window.
  assert.deepEqual(
    expandScheduleDates({
      kind: "monthly", mode: "weekday_of_month", interval: 1, ordinal: -1, weekday: 2,
      startsOn: "2026-09-01", endsOn: "2026-09-15",
    }),
    [],
  );
  assert.deepEqual(expandSchedule({ kind: "weekly", interval: 1, weekdays: [6], startsOn: "2026-10-05", endsOn: "2026-10-07" }, { startTime: "15:00", durationMinutes: 60 }), []);
});

test("manual dates: overlapping, unsorted and duplicated input collapses to one sorted set", () => {
  // recurrence.test.mjs covers the two-date case; this is the messy real one a
  // planner produces by clicking the same day twice on two different months.
  assert.deepEqual(
    expandScheduleDates({
      kind: "dates",
      dates: ["2026-10-09", "2026-10-05", "2026-10-09", "2026-09-30", "2026-10-05", "2026-09-30"],
    }),
    ["2026-09-30", "2026-10-05", "2026-10-09"],
  );
  // Dedup happens on the DATE, and expandSchedule carries it through to slots.
  const slots = expandSchedule(
    { kind: "dates", dates: ["2026-10-05", "2026-10-05"] },
    { startTime: "15:00", durationMinutes: 60 },
  );
  assert.equal(slots.length, 1);
});

test("invalid and excessive manual-date input returns structured validation", () => {
  assert.equal(opportunityScheduleSchema.safeParse({ kind: "dates", dates: [] }).success, false);
  assert.equal(
    opportunityScheduleSchema.safeParse({
      kind: "dates",
      dates: Array.from({ length: 367 }, () => "2026-10-05"),
    }).success,
    false,
  );
});
