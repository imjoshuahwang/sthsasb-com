// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

const save = vi.hoisted(() => vi.fn());
vi.mock("../actions", () => ({ saveShiftReflection: save }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { pickReflectionShift } from "../reflection-prompt";
import { ReflectionForm } from "../reflection-form";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-10-22T12:00:00Z");
const row = (id: string, endsAgoDays: number, over: Record<string, unknown> = {}) => ({
  id, attended: true, reflection: null,
  opportunity: { title: `Shift ${id}`, endsAt: new Date(NOW - endsAgoDays * DAY).toISOString() } as Opportunity,
  ...over,
}) as unknown as ResolvedSignup & { opportunity: Opportunity };

describe("pickReflectionShift", () => {
  it("takes the most recent attended shift inside the window", () => {
    expect(pickReflectionShift([row("old", 5), row("new", 1), row("older", 6)], NOW)?.id).toBe("new");
  });
  it("skips unattended, future and expired shifts", () => {
    expect(pickReflectionShift([row("a", 1, { attended: null }), row("f", -1), row("x", 8)], NOW)).toBeNull();
  });
  it("shows nothing once the latest shift is reflected", () => {
    expect(pickReflectionShift([row("a", 1, { reflection: "Good" }), row("b", 3)], NOW)).toBeNull();
  });
});

describe("ReflectionForm", () => {
  let host: HTMLDivElement;
  beforeEach(() => {
    const mem = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
    save.mockReset(); host = document.createElement("div"); document.body.appendChild(host);
  });
  afterEach(() => { host.remove(); vi.unstubAllGlobals(); });
  const btn = (t: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === t) as HTMLButtonElement;
  const mount = (el: HTMLElement) => act(() => { createRoot(el).render(createElement(ReflectionForm, { signupId: "s1", title: "Library" })); });

  it("saves the text, then goes away", async () => {
    save.mockResolvedValue({ ok: true, reflection: "Fun" });
    mount(host);
    expect(host.textContent).toContain("How did it go?");
    expect(btn("Save").disabled).toBe(true);
    const ta = host.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, "Fun");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { btn("Save").click(); });
    expect(save).toHaveBeenCalledWith("s1", "Fun");
    expect(host.textContent).toBe("");
  });

  it("dismiss hides it and stays hidden on the next visit", async () => {
    mount(host);
    await act(async () => { btn("Dismiss").click(); });
    expect(host.textContent).toBe("");
    const fresh = document.createElement("div");
    document.body.appendChild(fresh);
    mount(fresh);
    expect(fresh.textContent).toBe("");
    fresh.remove();
  });
});
