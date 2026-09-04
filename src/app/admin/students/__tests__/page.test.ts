import { describe, expect, it, vi } from "vitest";

const redirect = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ redirect }));

import AdminStudentsPage from "../page";

describe("duplicate student directory route", () => {
  it("redirects to the Hours Students roster", () => {
    AdminStudentsPage();
    expect(redirect).toHaveBeenCalledWith("/admin/hours?tab=students");
  });
});
