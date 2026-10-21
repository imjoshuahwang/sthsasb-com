// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mySignup } from "./fixtures";

const cancelMySignup = vi.hoisted(() => vi.fn(async () => ({ ok: true })));
vi.mock("@/components/student/actions", () => ({ cancelMySignup, signUpForOpportunity: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { SignupButton } from "../signup-button";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement | null = null;
afterEach(() => { host?.remove(); host = null; cancelMySignup.mockClear(); });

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
