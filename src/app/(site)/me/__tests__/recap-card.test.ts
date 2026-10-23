import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ dismissRecapAction: vi.fn() }));

import { RecapCard } from "../recap-card";

const lines = [
  { kind: "hours" as const, count: 2, text: "2 new hours entries" },
  { kind: "requests" as const, count: 1, text: "1 request decided" },
];

describe("RecapCard", () => {
  it("renders each line, a see-all link and a dismiss control", () => {
    const html = renderToStaticMarkup(createElement(RecapCard, { since: "2026-10-01T00:00:00Z", lines }));
    expect(html).toContain("2 new hours entries");
    expect(html).toContain("1 request decided");
    expect(html).toContain('href="/me#history"');
    expect(html).toContain('aria-label="Dismiss"');
  });

  it("renders nothing when there are no lines", () => {
    expect(renderToStaticMarkup(createElement(RecapCard, { since: "2026-10-01T00:00:00Z", lines: [] }))).toBe("");
  });

  it("renders nothing on a first visit (since is null)", () => {
    expect(renderToStaticMarkup(createElement(RecapCard, { since: null, lines }))).toBe("");
  });
});
