import { describe, expect, it } from "vitest";
import { weeklyStreak, type StreakDay } from "../core/streak";

// Mondays in 2026: Sep 28, Oct 5, 12, 19. "Today" is Wed Oct 21.
const TODAY = "2026-10-21";
const weekdays = (monday: string, dayType: StreakDay["dayType"] = "regular"): StreakDay[] =>
  [0, 1, 2, 3, 4].map((i) => {
    const d = new Date(`${monday}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + i);
    return { day: d.toISOString().slice(0, 10), dayType };
  });
const run = (attended: string[], schoolDays: StreakDay[] = []) => weeklyStreak({ attended, schoolDays, today: TODAY });

describe("weeklyStreak (#196)", () => {
  it("counts a continuous run, this week included", () => {
    expect(run(["2026-10-06", "2026-10-13", "2026-10-20"])).toEqual({ weeks: 3, pickItBackUp: false });
  });

  it("does not count this week as a miss while it is still going", () => {
    expect(run(["2026-10-06", "2026-10-13"])).toEqual({ weeks: 2, pickItBackUp: false });
  });

  it("survives one missed week inside the run", () => {
    // Oct 12 missed, but Oct 19, Oct 5 and Sep 28 were attended
    expect(run(["2026-09-29", "2026-10-06", "2026-10-20"]).weeks).toBe(3);
  });

  it("flags pick it back up when last week was the missed one", () => {
    expect(run(["2026-09-29", "2026-10-06"])).toEqual({ weeks: 2, pickItBackUp: true });
  });

  it("breaks on two misses", () => {
    // Oct 5 and Oct 12 both missed
    expect(run(["2026-09-29", "2026-10-20"]).weeks).toBe(1);
    expect(run(["2026-09-29"])).toEqual({ weeks: 0, pickItBackUp: false });
  });

  it("allows one miss per run, not one per gap", () => {
    // Oct 19 ok, Oct 12 miss, Oct 5 ok, Sep 28 miss ends the run
    expect(run(["2026-10-20", "2026-10-06", "2026-09-22"]).weeks).toBe(2);
  });

  it("skips weeks that are all no_school", () => {
    const calendar = [...weekdays("2026-10-12", "no_school"), ...weekdays("2026-10-05"), ...weekdays("2026-10-19")];
    expect(run(["2026-10-06", "2026-10-20"], calendar).weeks).toBe(2);
    // a skipped week is not a miss, so the one allowed miss is still available
    expect(run(["2026-09-22", "2026-10-06", "2026-10-20"], [...calendar, ...weekdays("2026-09-28")]).weeks).toBe(3);
  });

  it("skips back-to-back break weeks without counting misses", () => {
    const breaks = [...weekdays("2026-10-05", "no_school"), ...weekdays("2026-10-12", "no_school")];
    expect(run(["2026-09-29", "2026-10-20"], breaks).weeks).toBe(2);
  });

  it("a week with any school day is a normal week", () => {
    const calendar = [...weekdays("2026-10-12", "no_school").slice(0, 4), { day: "2026-10-16", dayType: "regular" as const }];
    expect(run(["2026-09-29", "2026-10-20"], calendar).weeks).toBe(1);
  });

  it("is zero with no attendance and ignores future dates", () => {
    expect(run([]).weeks).toBe(0);
    expect(run(["2026-11-03"]).weeks).toBe(0);
  });

  it("counts a week once however many shifts were attended", () => {
    expect(run(["2026-10-19", "2026-10-20", "2026-10-21"]).weeks).toBe(1);
  });

  it("buckets Monday to Sunday", () => {
    // Sun Oct 18 is in the week of Oct 12, Mon Oct 19 starts the next
    expect(run(["2026-10-18", "2026-10-19"]).weeks).toBe(2);
  });
});
