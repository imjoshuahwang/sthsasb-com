import { createElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getSession: mocks.getSession }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/shell/app-shell", () => ({
  StudentShell: ({ children }: { children: unknown }) => children,
}));

import SiteLayout from "../layout";

describe("student-facing layout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends a signed-in staff identity to the admin shell", async () => {
    mocks.getSession.mockResolvedValue({
      email: "advisor@esuhsd.org",
      name: "Alex Advisor",
      role: "admin",
      isStaff: true,
    });
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect:/admin");
    });

    await expect(
      SiteLayout({ children: createElement("p", null, "student content") }),
    ).rejects.toThrow("redirect:/admin");
    expect(mocks.redirect).toHaveBeenCalledWith("/admin");
  });

  it("continues rendering the student shell for a student", async () => {
    mocks.getSession.mockResolvedValue({
      email: "12345678@students.esuhsd.org",
      name: "Student Example",
      role: "student",
      isStaff: false,
    });

    await expect(
      SiteLayout({ children: createElement("p", null, "student content") }),
    ).resolves.toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("continues rendering public pages without a session", async () => {
    mocks.getSession.mockResolvedValue(null);

    await expect(
      SiteLayout({ children: createElement("p", null, "public content") }),
    ).resolves.toBeTruthy();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
