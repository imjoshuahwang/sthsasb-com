import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  updateEvent: vi.fn(async (id: string) => ({ id, name: "Ev" })),
  updateOpportunity: vi.fn(async () => ({})),
  getEventPlan: vi.fn(async () => ({ event: { id: "e1" }, series: [], shifts: [{ id: "s1" }, { id: "s2" }] })),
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
import { setEventColorAction } from "../actions";

beforeEach(() => vi.clearAllMocks());

describe("setEventColorAction", () => {
  it("writes the event and every shift in one action", async () => {
    const r = await setEventColorAction("e1", "var(--forest)");
    expect(r.ok).toBe(true);
    expect(h.updateEvent).toHaveBeenCalledWith("e1", { color: "var(--forest)" }, "a@b.c");
    expect(h.updateOpportunity).toHaveBeenCalledTimes(2);
  });
  it("rejects an empty colour", async () => {
    expect((await setEventColorAction("e1", "")).ok).toBe(false);
    expect(h.updateEvent).not.toHaveBeenCalled();
  });
});
