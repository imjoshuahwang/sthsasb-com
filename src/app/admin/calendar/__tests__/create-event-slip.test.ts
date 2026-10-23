import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  createEventPlan: vi.fn(async (_i: { event: { requiresSlip?: boolean } }) => ({ event: { id: "e1", name: "Ev" }, shifts: [] })),
  updateEvent: vi.fn(async (id: string, _p?: object) => ({ id, name: "Ev" })),
  updateSeries: vi.fn(async (_i: { template?: object }) => ({ event: { id: "e1", name: "Ev" }, shifts: [] })),
}));

vi.mock("@/lib/data", () => ({ db: h }));
vi.mock("@/lib/actions", () => ({
  ActionError: class extends Error {},
  staffAction: async (_m: string, fn: (s: { email: string }) => Promise<unknown>) => {
    try { return { ok: true, data: await fn({ email: "a@b.c" }) }; } catch (e) { return { ok: false, error: (e as Error).message }; }
  },
}));
vi.mock("@/lib/data/public-cache", () => ({ revalidatePublicOpportunities: vi.fn() }));
vi.mock("../../revalidate", () => ({ revalidateFor: vi.fn() }));
import { createEventPlanAction, updateEventAction, updateSeriesAction } from "../actions";

const event = { name: "Dance", defaultLocation: "Gym", color: "var(--forest)" };

beforeEach(() => vi.clearAllMocks());

describe("requiresSlip passthrough", () => {
  it("create passes requiresSlip to the data layer", async () => {
    await createEventPlanAction({ event: { ...event, requiresSlip: true }, status: "draft" });
    expect(h.createEventPlan.mock.calls[0][0].event.requiresSlip).toBe(true);
  });
  it("create defaults requiresSlip to false", async () => {
    await createEventPlanAction({ event, status: "draft" });
    expect(h.createEventPlan.mock.calls[0][0].event.requiresSlip).toBe(false);
  });
  it("update passes requiresSlip and leaves it out when unset", async () => {
    await updateEventAction("e1", { requiresSlip: true });
    expect(h.updateEvent.mock.calls[0][1]).toMatchObject({ requiresSlip: true });
    await updateEventAction("e1", { name: "X" });
    expect(h.updateEvent.mock.calls[1][1]).not.toHaveProperty("requiresSlip");
  });
  it("a one-field patch leaves welcomeMessage, category and requiresSlip untouched", async () => {
    await updateEventAction("e1", { name: "X" });
    expect(h.updateEvent.mock.calls[0][1]).toEqual({ name: "X" });
  });
  it("an explicit empty string still clears a field", async () => {
    await updateEventAction("e1", { welcomeMessage: "", category: "" });
    expect(h.updateEvent.mock.calls[0][1]).toEqual({ welcomeMessage: "", category: "" });
  });
});

describe("series template patch", () => {
  it("a one-field template edit leaves description untouched", async () => {
    await updateSeriesAction({ seriesId: "s1", opportunityId: "o1", scope: "series", template: { title: "X" } });
    expect(h.updateSeries.mock.calls[0][0].template).toEqual({ title: "X" });
  });
});

describe("event-day roles", () => {
  it("passes explicit shifts and their capacities through the create action", async () => {
    const shift = {
      startsAt: "2026-10-16T23:00:00.000Z",
      endsAt: "2026-10-17T01:00:00.000Z",
      template: { title: "Tickets", description: "", location: "Gym", startTime: "16:00",
        durationMinutes: 120, capacity: 3, hoursValue: 2, bonusHours: 0 },
    };
    const result = await createEventPlanAction({ event, series: null, shifts: [shift], status: "draft" });
    expect(result.ok).toBe(true);
    expect(h.createEventPlan.mock.calls[0][0]).toMatchObject({ series: null, shifts: [shift] });
  });
});
