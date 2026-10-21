// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ completeStudentProfile: vi.fn(async () => undefined) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { ProfileWizard } from "../profile-wizard";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("ProfileWizard", () => {
  it("uses the 8-box student ID input, a period list and step count", async () => {
    const c = document.createElement("div");
    document.body.replaceChildren(c);
    await act(async () => createRoot(c).render(createElement(ProfileWizard)));
    expect(c.querySelector("#wel-student-id-0")).not.toBeNull();
    expect(c.querySelector("#wel-student-id-7")).not.toBeNull();
    expect(c.querySelector("#wel-period")?.tagName).not.toBe("INPUT");
    expect(c.textContent).toContain("Step 1 of 3");
    const next = [...c.querySelectorAll("button")].find((b) => b.textContent === "Next")!;
    await act(async () => next.click());
    expect(c.querySelector('[role="alert"]')?.textContent).toMatch(/grade|8 digits/i);
  });
});
