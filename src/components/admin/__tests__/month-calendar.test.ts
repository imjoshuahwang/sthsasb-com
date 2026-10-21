import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
import { MonthCalendar, type CalendarEntry } from "../month-calendar";

const entry: CalendarEntry = {
  id: "a", date: "2026-09-04", kind: "shift", title: "Setup", detail: "", color: "var(--primary)", href: "/x", muted: false,
};

beforeEach(() => {
  vi.useFakeTimers();
  // 2026-09-04 19:00 in Los Angeles is already 2026-09-05 in UTC.
  vi.setSystemTime(new Date("2026-09-05T02:00:00Z"));
  process.env.TZ = "Pacific/Apia";
});
afterEach(() => { vi.useRealTimers(); delete process.env.TZ; });

describe("MonthCalendar", () => {
  it("marks today by the school calendar, not the browser clock", () => {
    const html = renderToStaticMarkup(createElement(MonthCalendar, { entries: [entry], initialMonth: null, selectedDate: null }));
    expect(html).toContain("September 2026");
    expect(html).toMatch(/data-day="2026-09-04"[^>]*data-today="true"|data-today="true"[^>]*data-day="2026-09-04"/);
    expect(html.match(/data-today="true"/g)?.length).toBe(1);
  });

  it("makes days with nothing on them inert", () => {
    const html = renderToStaticMarkup(createElement(MonthCalendar, { entries: [entry], initialMonth: "2026-09", selectedDate: null }));
    expect(html.match(/data-day="/g)?.length).toBeGreaterThan(28);
    expect(html.match(/<button[^>]*data-day=/g)?.length).toBe(1);
  });
});
