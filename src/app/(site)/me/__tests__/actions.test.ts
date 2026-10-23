import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  markSeen: vi.fn(async (_email: string, _opts?: { dismiss?: boolean }) => true),
  session: { email: "a1@students.sths.org", name: "Ada" } as { email: string; name: string } | null,
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/data", () => ({ db: { markSeen: m.markSeen } }));
vi.mock("@/lib/auth", () => ({ getSession: async () => m.session }));

import { dismissRecapAction } from "../actions";

beforeEach(() => {
  m.markSeen.mockClear();
  m.session = { email: "a1@students.sths.org", name: "Ada" };
});

describe("dismissRecapAction", () => {
  it("marks the session student seen with dismiss", async () => {
    expect(await dismissRecapAction()).toEqual({ ok: true });
    expect(m.markSeen).toHaveBeenCalledWith("a1@students.sths.org", { dismiss: true });
  });

  it("refuses when signed out", async () => {
    m.session = null;
    expect(await dismissRecapAction()).toMatchObject({ ok: false });
    expect(m.markSeen).not.toHaveBeenCalled();
  });
});
