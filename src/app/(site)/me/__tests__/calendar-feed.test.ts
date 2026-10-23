import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ issueCalendarFeedAction: vi.fn() }));

import { CalendarFeedView, webcalUrl } from "../calendar-feed";

const noop = () => {};
const render = (props: { hasLink: boolean; url: string | null }) =>
  renderToStaticMarkup(createElement(CalendarFeedView, { ...props, pending: false, onIssue: noop, onCopy: noop }));

describe("CalendarFeedView", () => {
  it("offers to make a link when there is none", () => {
    const html = render({ hasLink: false, url: null });
    expect(html).toContain("Get calendar link");
    expect(html).not.toContain("Regenerate");
    expect(html).not.toContain("calendar-feed-url");
  });

  it("shows only Regenerate (no URL) for an existing link on a later visit", () => {
    const html = render({ hasLink: true, url: null });
    expect(html).toContain("Regenerate link");
    expect(html).not.toContain("api/calendar");
  });

  it("shows the full URL once with Copy and a webcal link after issuing", () => {
    const url = "https://sthsasb.com/api/calendar/abc_DEF-123.ics";
    const html = render({ hasLink: true, url });
    expect(html).toContain(`value="${url}"`);
    expect(html).toContain("readOnly");
    expect(html).toContain(">Copy<");
    expect(html).toContain('href="webcal://sthsasb.com/api/calendar/abc_DEF-123.ics"');
    expect(html).toContain("Regenerate link");
  });

  it("webcalUrl swaps the scheme only", () => {
    expect(webcalUrl("http://localhost:3000/api/calendar/x.ics")).toBe("webcal://localhost:3000/api/calendar/x.ics");
  });
});
