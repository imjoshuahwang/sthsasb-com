import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HoursProgress, nextShiftOf } from "../hours-progress";

const render = (props: { total: number; goal: number }, ...children: React.ReactNode[]) =>
  renderToStaticMarkup(createElement(HoursProgress, props, ...children));

describe("HoursProgress", () => {
  it("shows hours against the goal as a progressbar", () => {
    const html = render({ total: 14, goal: 25 });
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="14"');
    expect(html).toContain('aria-valuemax="25"');
    expect(html).toContain('aria-valuetext="14 of 25 hours, 11 to go"');
    expect(html).toContain(">14<");
    expect(html).toContain("of 25 hours");
  });

  it("caps the ring at the goal and says so when met", () => {
    const html = render({ total: 30, goal: 25 });
    expect(html).toContain('aria-valuenow="25"');
    expect(html).toContain("goal met");
  });

  it("zero hours is encouraging and links to the board", () => {
    const html = render({ total: 0, goal: 25 });
    expect(html).toContain('href="#board"');
    expect(html).toContain("Find your first shift");
  });

  it("does not show the empty-state link once there are hours", () => {
    expect(render({ total: 2, goal: 25 })).not.toContain('href="#board"');
  });

  it("renders children in the slot beneath the ring", () => {
    const html = render({ total: 5, goal: 25 }, createElement("p", { key: "a" }, "streak line"));
    expect(html.indexOf("progressbar")).toBeLessThan(html.indexOf("streak line"));
    expect(html).toContain('data-slot="hours-progress-lines"');
  });
});

const signup = (id: string, startsAt: string, slot = "confirmed", position = 0) =>
  ({ id, slot, position, opportunity: { id: `o-${id}`, title: `T${id}`, startsAt } }) as never;

describe("nextShiftOf", () => {
  const now = Date.parse("2026-10-22T12:00:00Z");
  it("picks the soonest signup that has not started", () => {
    const next = nextShiftOf(
      [signup("1", "2026-10-20T12:00:00Z"), signup("3", "2026-11-01T12:00:00Z"), signup("2", "2026-10-25T12:00:00Z")],
      now,
    );
    expect(next?.id).toBe("2");
  });
  it("is null with nothing upcoming", () => {
    expect(nextShiftOf([signup("1", "2026-10-20T12:00:00Z")], now)).toBeNull();
  });
});
