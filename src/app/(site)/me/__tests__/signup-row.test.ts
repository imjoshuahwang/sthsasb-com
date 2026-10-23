import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ADVISOR_LABEL } from "@/lib/copy";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

vi.mock("@/components/student/actions", () => ({ cancelMySignup: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { SignupRow } from "../signup-row";

// Fixed clock: the shift starts at 13:00 UTC; the row reads Date.now() once.
const STARTS = Date.parse("2031-03-01T13:00:00Z");
const render = (attended: boolean | null, details?: string) =>
  renderToStaticMarkup(createElement(SignupRow, {
    signup: {
      id: "su1", opportunityId: "o1", studentEmail: "a@x.test", studentName: "Ann", state: "active",
      attended, createdAt: "2031-01-01T00:00:00Z", slot: "confirmed", position: 0,
      opportunity: { id: "o1", title: "Rally", location: "Gym", details, startsAt: new Date(STARTS).toISOString(), endsAt: new Date(STARTS + 3600_000).toISOString(), bonusHours: 0 },
    } as unknown as ResolvedSignup & { opportunity: Opportunity },
  }));

describe("SignupRow cancel affordance (#154)", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("shows instructions as plain text only when present", () => {
    expect(render(null, "Meet at Gym. <script>alert(1)</script>")).toContain("Meet at Gym. &lt;script&gt;alert(1)&lt;/script&gt;");
    expect(render(null, "")).not.toContain("whitespace-pre-wrap");
  });

  it("before the shift and unmarked: Cancel is offered", () => {
    vi.setSystemTime(STARTS - 1);
    const html = render(null);
    expect(html).toContain("Cancel");
    expect(html).not.toContain(`Ask ${ADVISOR_LABEL}`);
  });

  it("once the shift has started: Cancel is hidden and the advisor line shows", () => {
    vi.setSystemTime(STARTS);
    const html = render(null);
    expect(html).not.toContain(">Cancel<");
    expect(html).toContain(`Ask ${ADVISOR_LABEL}`);
  });

  it("once attendance is marked (present or absent), even before the start", () => {
    vi.setSystemTime(STARTS - 3600_000);
    for (const attended of [true, false]) {
      const html = render(attended);
      expect(html).not.toContain(">Cancel<");
      expect(html).toContain(`Ask ${ADVISOR_LABEL}`);
    }
  });
});
