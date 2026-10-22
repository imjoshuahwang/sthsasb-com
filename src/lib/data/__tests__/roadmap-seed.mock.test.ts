import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDb } from "../mock";
import { ROADMAP, seedRoadmap } from "@/lib/roadmap";

vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-08-05T12:00:00Z") });

const ACTOR = "phamm@esuhsd.org";
const NOW = new Date("2026-08-05T12:00:00Z");

describe("roadmap seed on the mock backend", () => {
  beforeEach(() => { delete (globalThis as { __asbStore?: unknown }).__asbStore; });

  it("creates every roadmap entry as a draft, hidden from students", async () => {
    const before = (await mockDb.listEventPlans({ includeHidden: true })).length;
    const r = await seedRoadmap(mockDb, ACTOR, NOW);
    expect(r.schoolYear).toBe("2026-27");
    expect(r.created).toHaveLength(ROADMAP.length);

    const plans = await mockDb.listEventPlans({ includeHidden: true });
    const seeded = plans.filter((p) => r.created.includes(p.event.name));
    expect(plans.length - before).toBe(ROADMAP.length);
    for (const p of seeded) {
      expect(p.shifts).toHaveLength(1);
      expect(p.shifts[0].status).toBe("draft");
    }
    // Student view: none of them.
    const visible = await mockDb.listEventPlans();
    expect(visible.some((p) => r.created.includes(p.event.name))).toBe(false);
    const board = await mockDb.listOpportunities();
    expect(board.some((o) => r.created.includes(o.title))).toBe(false);
  });

  it("puts Aug-Dec in the first calendar year and Jan-Jun in the next", async () => {
    await seedRoadmap(mockDb, ACTOR, NOW);
    const plans = await mockDb.listEventPlans({ includeHidden: true });
    const startOf = (name: string) => plans.find((p) => p.event.name === name)!.shifts[0].startsAt;
    expect(startOf("Homecoming 2026-27")).toMatch(/^2026-10/);
    expect(startOf("Prom 2026-27")).toMatch(/^2027-04/);
  });

  it("a second run creates nothing and duplicates nothing", async () => {
    await seedRoadmap(mockDb, ACTOR, NOW);
    const count = (await mockDb.listEventPlans({ includeHidden: true })).length;
    const again = await seedRoadmap(mockDb, ACTOR, NOW);
    expect(again.created).toEqual([]);
    expect(again.skipped).toHaveLength(ROADMAP.length);
    expect((await mockDb.listEventPlans({ includeHidden: true })).length).toBe(count);
  });

  it("fills only what is missing, and a new school year seeds fresh", async () => {
    await seedRoadmap(mockDb, ACTOR, NOW);
    const club = (await mockDb.listEventPlans({ includeHidden: true })).find((p) => p.event.name === "Club Rush 2026-27")!;
    await mockDb.deleteEvent(club.event.id, ACTOR);
    const fill = await seedRoadmap(mockDb, ACTOR, NOW);
    expect(fill.created).toEqual(["Club Rush 2026-27"]);
    const next = await seedRoadmap(mockDb, ACTOR, new Date("2027-08-05T12:00:00Z"));
    expect(next.schoolYear).toBe("2027-28");
    expect(next.created).toHaveLength(ROADMAP.length);
  });
});
