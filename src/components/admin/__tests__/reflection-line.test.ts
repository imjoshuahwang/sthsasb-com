// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

vi.mock("@/components/admin/remove-signup-dialog", () => ({ RemoveSignupDialog: () => null }));

import { ReflectionLine } from "../reflection-line";
import { AttendanceRow } from "../attendance-row";
import { StudentSignupsPanel } from "@/app/admin/students/[email]/student-signups-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let hosts: HTMLElement[] = [];
function mount(el: React.ReactElement) {
  const host = document.createElement("div");
  document.body.append(host);
  hosts.push(host);
  const root = createRoot(host);
  act(() => root.render(el));
  return host;
}
afterEach(() => { hosts.forEach((h) => h.remove()); hosts = []; });

const signup = (over: Partial<ResolvedSignup> = {}) => ({
  id: "s1", opportunityId: "o1", studentEmail: "a@x", studentName: "Ana", state: "active", attended: true,
  slot: "confirmed", position: 1, createdAt: "2026-10-01T16:00:00Z", reflection: null, reflectedAt: null,
  ...over,
}) as ResolvedSignup;
const WITH = { reflection: "Ran the ticket table", reflectedAt: "2026-10-22T20:05:00Z" };

describe("ReflectionLine", () => {
  it("renders the text and when it was written", () => {
    const h = mount(createElement(ReflectionLine, WITH));
    expect(h.textContent).toContain("Ran the ticket table");
    expect(h.querySelector("time")?.getAttribute("datetime")).toBe(WITH.reflectedAt);
  });
  it("renders nothing for null, blank or missing text", () => {
    for (const reflection of [null, undefined, "", "   "]) {
      expect(mount(createElement(ReflectionLine, { reflection, reflectedAt: WITH.reflectedAt })).innerHTML).toBe("");
    }
  });
  it("shows text as plain text, never markup", () => {
    const h = mount(createElement(ReflectionLine, { reflection: "<b>hi</b>", reflectedAt: null }));
    expect(h.querySelector("b")).toBeNull();
    expect(h.textContent).toContain("<b>hi</b>");
  });
});

describe("advisor surfaces", () => {
  const props = { showPosition: false, pending: false, onMark: () => {} };
  it("attendance row shows a reflection and nothing when empty", () => {
    expect(mount(createElement("ul", null, createElement(AttendanceRow, { ...props, signup: signup(WITH) }))).textContent).toContain("Ran the ticket table");
    expect(mount(createElement("ul", null, createElement(AttendanceRow, { ...props, signup: signup() }))).querySelector("time")).toBeNull();
  });
  it("shows Clear phone only for a signup with a bound device", () => {
    const unbound = mount(createElement("ul", null, createElement(AttendanceRow, { ...props, signup: signup({ checkinDevice: null }) })));
    const bound = mount(createElement("ul", null, createElement(AttendanceRow, { ...props, signup: signup({ checkinDevice: "phone-1" }) })));
    expect(unbound.textContent).not.toContain("Clear phone");
    expect(bound.textContent).toContain("Clear phone");
  });
  it("student detail lists the reflection under its shift", () => {
    const opportunity = { title: "Bake sale", startsAt: "2026-10-21T16:00:00Z" } as Opportunity;
    expect(mount(createElement(StudentSignupsPanel, { signups: [{ ...signup(WITH), opportunity }] })).textContent).toContain("Ran the ticket table");
    expect(mount(createElement(StudentSignupsPanel, { signups: [{ ...signup(), opportunity }] })).querySelector("time")).toBeNull();
  });
});
