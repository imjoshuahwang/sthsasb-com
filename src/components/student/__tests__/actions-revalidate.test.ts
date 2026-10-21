import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  tags: [] as [string, unknown][],
  signUp: vi.fn(async () => ({ id: "s1" })),
  cancelSignup: vi.fn(async () => undefined),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: (tag: string, profile: unknown) => { m.tags.push([tag, profile]); },
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("@/lib/data", () => ({ db: { signUp: m.signUp, cancelSignup: m.cancelSignup } }));
vi.mock("@/lib/auth", () => ({ getSession: async () => ({ email: "a1@students.sths.org", name: "Ada" }) }));

import { cancelMySignup, signUpForOpportunity } from "../actions";

beforeEach(() => { m.tags = []; });

describe("signup writes revalidate board and leaderboard stale-while-revalidate", () => {
  it("signUp", async () => {
    await signUpForOpportunity("o1");
    expect(m.tags).toEqual(expect.arrayContaining([["public-opportunities", "max"], ["public-leaderboard", "max"]]));
  });
  it("cancel", async () => {
    await cancelMySignup("s1", "o1");
    expect(m.tags).toEqual(expect.arrayContaining([["public-opportunities", "max"], ["public-leaderboard", "max"]]));
  });
});
