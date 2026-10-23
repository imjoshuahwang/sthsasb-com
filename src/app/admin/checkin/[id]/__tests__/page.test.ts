import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ getSession: vi.fn(), mint: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getSession: s.getSession }));
vi.mock("@/lib/checkin", () => ({ currentCheckinCode: s.mint }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); },
}));
vi.mock("../qr-display", () => ({ QrDisplay: () => null }));

import AdminCheckinPage from "../page";

const props = { params: Promise.resolve({ id: "opp1" }) } as never;
beforeEach(() => { s.getSession.mockReset(); s.mint.mockReset(); });

describe("admin check-in page", () => {
  it.each([["no session", null], ["student", { isStaff: false }]])("never mints a code for %s", async (_n, session) => {
    s.getSession.mockResolvedValue(session);
    await expect(AdminCheckinPage(props)).rejects.toThrow("REDIRECT:/login?next=/admin/checkin/opp1");
    expect(s.mint).not.toHaveBeenCalled();
  });

  it("mints for staff", async () => {
    s.getSession.mockResolvedValue({ isStaff: true });
    s.mint.mockResolvedValue({ title: "t", state: "open", startsAt: "x", token: "a.b", refreshInMs: 1000 });
    await AdminCheckinPage(props);
    expect(s.mint).toHaveBeenCalledWith("opp1");
  });
});
