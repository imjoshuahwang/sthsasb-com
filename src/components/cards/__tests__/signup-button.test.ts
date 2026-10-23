// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mySignup } from "./fixtures";

const cancelMySignup = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
const signUpForOpportunity = vi.hoisted(() => vi.fn(async () => ({ ok: true, signup: { slot: "confirmed" } })));
const success = vi.hoisted(() => vi.fn());
vi.mock("@/components/student/actions", () => ({ cancelMySignup, signUpForOpportunity }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success } }));

import { SignupButton } from "../signup-button";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement | null = null;
afterEach(() => { host?.remove(); host = null; cancelMySignup.mockClear(); signUpForOpportunity.mockClear(); success.mockClear(); });

const btn = (el: HTMLElement, text: string) =>
  [...el.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) as HTMLButtonElement | undefined;

describe("signup button cancel", () => {
  it("asks to confirm before cancelling", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    act(() => {
      createRoot(host!).render(createElement(SignupButton, {
        opportunityId: "o1", status: "open", spotsLeft: 3, hasSession: true, existingSignup: mySignup, returnTo: "/",
      }));
    });
    act(() => { btn(host!, "Cancel")!.click(); });
    expect(cancelMySignup).not.toHaveBeenCalled();
    expect(host.textContent).toContain("Cancel this signup?");
    act(() => { btn(host!, "Keep")!.click(); });
    expect(cancelMySignup).not.toHaveBeenCalled();
    expect(btn(host, "Cancel")).toBeDefined();
    act(() => { btn(host!, "Cancel")!.click(); });
    await act(async () => { btn(host!, "Yes, cancel")!.click(); });
    expect(cancelMySignup).toHaveBeenCalledWith("s1", "o1");
  });
});

describe("signup button board states", () => {
  const render = (props: Record<string, unknown>) => {
    host?.remove();
    host = document.createElement("div");
    document.body.appendChild(host);
    act(() => {
      createRoot(host!).render(createElement(SignupButton, {
        opportunityId: "o1", status: "open", spotsLeft: 3, hasSession: true, existingSignup: null, returnTo: "/", ...props,
      } as never));
    });
    return host;
  };

  it("shows shift details in the signup confirmation", async () => {
    const el = render({ details: "Bring gloves. Meet at the gym." });
    await act(async () => { btn(el, "Sign Up")!.click(); });
    expect(success).toHaveBeenCalledWith("Signup confirmed", { description: "Bring gloves. Meet at the gym." });
  });

  it("shows a chip for a confirmed signup and a waitlisted one", () => {
    expect(render({ existingSignup: mySignup }).textContent).toContain("You're in");
    const waitlisted = { ...mySignup, slot: "waitlist", position: 2 } as never;
    expect(render({ existingSignup: waitlisted }).textContent).toContain("Waitlisted #2");
  });

  it("offers Join Waitlist on a full shift", () => {
    const el = render({ spotsLeft: 0 });
    expect(btn(el, "Join Waitlist")).toBeDefined();
    expect(btn(el, "Sign Up")).toBeUndefined();
  });

  it("shows Ended with no Sign Up on a finished shift", () => {
    const el = render({ endsAt: "2020-01-01T00:00:00.000Z" });
    expect(el.textContent).toContain("Ended");
    expect(btn(el, "Sign Up")).toBeUndefined();
    expect(btn(el, "Join Waitlist")).toBeUndefined();
  });
});
