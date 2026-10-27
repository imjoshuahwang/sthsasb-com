// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ signIn: vi.fn(async () => ({ error: "Incorrect email or password." })), register: vi.fn(async () => undefined) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { LoginCard } from "../login-card";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function mount() {
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  await act(async () => createRoot(container).render(createElement(LoginCard, { next: "", studentDomain: "students.esuhsd.org" })));
  return container;
}

describe("LoginCard", () => {
  it("signs in by default with a forgot-password link and autocomplete hints", async () => {
    const c = await mount();
    expect(c.querySelector("#signin-email")!.getAttribute("autocomplete")).toBe("email");
    expect(c.querySelector("#signin-password")!.getAttribute("autocomplete")).toBe("current-password");
    const forgot = [...c.querySelectorAll("a")].find((a) => a.textContent === "Forgot password?");
    expect(forgot?.getAttribute("href")).toBe("/login/reset");
    expect(c.textContent).toContain("Your ASB advisor");
    expect([...c.querySelectorAll("button")].filter((b) => b.textContent === "Sign in")).toHaveLength(1);
  });

  it("toggles to register through a link, not tabs", async () => {
    const c = await mount();
    expect(c.querySelector('[role="tablist"]')).toBeNull();
    const toggle = [...c.querySelectorAll("button")].find((b) => /create an account/i.test(b.textContent ?? ""))!;
    await act(async () => toggle.click());
    expect(c.querySelector("#signin-email")).toBeNull();
    const back = [...c.querySelectorAll("button")].find((b) => /^already have an account/i.test(b.textContent ?? ""));
    expect(back).toBeTruthy();
  });

  it("renders a failed sign-in error inline under the form (#342)", async () => {
    const c = await mount();
    (c.querySelector("#signin-email") as HTMLInputElement).value = "pham@esuhsd.org";
    (c.querySelector("#signin-password") as HTMLInputElement).value = "wrong";
    await act(async () => c.querySelector("form")!.requestSubmit());
    const alert = c.querySelector("#signin-error");
    expect(alert?.getAttribute("role")).toBe("alert");
    expect(alert?.textContent).toBe("Incorrect email or password.");
  });
});
