// @vitest-environment jsdom
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { opp } from "./fixtures";

vi.mock("@/components/cards/signup-button", () => ({ SignupButton: () => null }));

import { OpportunityBoard } from "../opportunity-board";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const buckets = {
  active: [opp({ id: "a1", title: "Alpha", eventId: "ea" }), opp({ id: "b1", title: "Beta", eventId: "eb", category: "Events" })],
  full: [opp({ id: "f1", title: "Fulltitle", eventId: "ef" })],
  closed: [],
  later: [],
  past: [opp({ id: "p1", title: "Pasttitle", eventId: "ep" })],
};

let host: HTMLDivElement | null = null;
function mount() {
  host = document.createElement("div");
  document.body.appendChild(host);
  act(() => {
    createRoot(host!).render(createElement(OpportunityBoard, { buckets, hasSession: false, mySignups: {} } as never));
  });
  return host;
}
afterEach(() => { host?.remove(); host = null; });

describe("opportunity board", () => {
  it("lists every active row as a link to /o/[id], with no flip card", () => {
    const el = mount();
    const hrefs = [...el.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/o/a1");
    expect(hrefs).toContain("/o/b1");
    expect(el.querySelector("[aria-pressed]")).toBeNull();
  });

  it("gives the category tabs tablist/tab/tabpanel roles", () => {
    const el = mount();
    expect(el.querySelector('[role="tablist"]')).not.toBeNull();
    const tabs = [...el.querySelectorAll('[role="tab"]')];
    expect(tabs.length).toBe(3);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    act(() => { (tabs[2] as HTMLElement).click(); });
    expect(el.querySelectorAll('[role="tab"]')[2].getAttribute("aria-selected")).toBe("true");
    expect(el.querySelector('[role="tabpanel"]')).not.toBeNull();
  });

  it("closes the Archive on Escape", () => {
    const el = mount();
    const trigger = [...el.querySelectorAll("button")].find((b) => b.textContent?.includes("Archive"))!;
    act(() => { trigger.click(); });
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(el.textContent).toContain("Pasttitle");
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(el.textContent).not.toContain("Pasttitle");
  });

  it("lists full shifts in the main feed", () => {
    const el = mount();
    expect(el.querySelector('a[href="/o/f1"]')).not.toBeNull();
  });
});
