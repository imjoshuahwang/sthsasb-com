import { beforeEach, describe, expect, it, vi } from "vitest";

const jar = new Map<string, string>();
const checkIn = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => { jar.set(n, v); },
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getSession: async () => ({ email: "kid@example.com" }) }));
vi.mock("@/lib/checkin", () => ({ checkIn: (...a: unknown[]) => checkIn(...a) }));

import { checkInAction } from "../actions";

beforeEach(() => { jar.clear(); checkIn.mockReset(); });

describe("checkInAction device id", () => {
  it("passes the issued device id into checkIn and reuses it next time", async () => {
    checkIn.mockResolvedValue({ ok: true, already: false, title: "T" });
    await checkInAction("opp1", "tok");
    const id = checkIn.mock.calls[0][0].deviceId;
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    await checkInAction("opp1", "tok");
    expect(checkIn.mock.calls[1][0].deviceId).toBe(id);
  });

  it("returns the device-used outcome unchanged", async () => {
    const outcome = { ok: false, reason: "device-used", message: "This phone already checked in someone else for this shift. Ask your ASB advisor." };
    checkIn.mockResolvedValue(outcome);
    expect(await checkInAction("opp1", "tok")).toEqual(outcome);
  });
});
