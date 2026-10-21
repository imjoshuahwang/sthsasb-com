/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
// Proof for the pure schedule expander (src/lib/opportunities/schedule.ts).
// Node strips the TypeScript natively, which is the whole point of keeping the
// expander free of next/*, database, and path-alias imports.
import { test } from "vitest";
import assert from "node:assert/strict";

import { expandSchedule, expandScheduleDates, opportunityScheduleSchema } from "@/lib/opportunities/schedule.ts";

const laTime = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", hour12: false, hour: "2-digit", minute: "2-digit",
});
const wall = (iso) => laTime.format(new Date(iso));
const shift = { startTime: "15:00", durationMinutes: 120 };

test("3pm stays 3pm across the Nov 2 2025 fall-back", () => {
  const out = expandSchedule(
    { kind: "daily", interval: 1, startsOn: "2025-11-01", endsOn: "2025-11-03" },
    shift,
  );
  assert.deepEqual(out.map((o) => o.date), ["2025-11-01", "2025-11-02", "2025-11-03"]);
  assert.deepEqual(out.map((o) => wall(o.startsAt)), ["15:00", "15:00", "15:00"]);
  // Offsets really do differ across the boundary, so this is not a no-op.
  assert.equal(out[0].startsAt, "2025-11-01T22:00:00.000Z");
  assert.equal(out[2].startsAt, "2025-11-03T23:00:00.000Z");
});

test("3pm stays 3pm across the Mar 8 2026 spring-forward", () => {
  const out = expandSchedule(
    { kind: "daily", interval: 1, startsOn: "2026-03-07", endsOn: "2026-03-09" },
    shift,
  );
  assert.deepEqual(out.map((o) => wall(o.startsAt)), ["15:00", "15:00", "15:00"]);
  assert.equal(out[0].startsAt, "2026-03-07T23:00:00.000Z");
  assert.equal(out[2].startsAt, "2026-03-09T22:00:00.000Z");
});

test("monthly by day-of-month skips months without the day", () => {
  assert.deepEqual(
    expandScheduleDates({
      kind: "monthly", mode: "day_of_month", interval: 1, dayOfMonth: 31,
      startsOn: "2026-01-31", endsOn: "2026-06-30",
    }),
    ["2026-01-31", "2026-03-31", "2026-05-31"],
  );
});

test("monthly by weekday handles 'last'", () => {
  assert.deepEqual(
    expandScheduleDates({
      kind: "monthly", mode: "weekday_of_month", interval: 1, ordinal: -1, weekday: 2,
      startsOn: "2026-01-01", endsOn: "2026-03-31",
    }),
    ["2026-01-27", "2026-02-24", "2026-03-31"],
  );
});

test("weekly honours interval and multiple weekdays", () => {
  assert.deepEqual(
    expandScheduleDates({
      kind: "weekly", interval: 2, weekdays: [3, 1], startsOn: "2026-09-01", endsOn: "2026-09-30",
    }),
    ["2026-09-02", "2026-09-14", "2026-09-16", "2026-09-28", "2026-09-30"],
  );
});

test("manual dates are deduplicated and returned chronologically", () => {
  assert.deepEqual(
    expandScheduleDates({ kind: "dates", dates: ["2026-05-04", "2026-01-02", "2026-05-04"] }),
    ["2026-01-02", "2026-05-04"],
  );
});

test("the schema rejects a missing end date and a run over one school year", () => {
  assert.equal(
    opportunityScheduleSchema.safeParse({ kind: "weekly", interval: 1, weekdays: [1], startsOn: "2026-01-05" }).success,
    false,
  );
  assert.equal(
    opportunityScheduleSchema.safeParse({ kind: "daily", interval: 1, startsOn: "2026-01-01", endsOn: "2027-01-02" }).success,
    false,
  );
  assert.equal(
    opportunityScheduleSchema.safeParse({ kind: "daily", interval: 1, startsOn: "2026-01-01", endsOn: "2026-12-31" }).success,
    true,
  );
  assert.equal(opportunityScheduleSchema.safeParse({ kind: "dates", dates: ["2026-02-30"] }).success, false);
  assert.throws(() => expandScheduleDates({ kind: "daily", interval: 1, startsOn: "2026-01-01", endsOn: "2028-01-01" }));
});
