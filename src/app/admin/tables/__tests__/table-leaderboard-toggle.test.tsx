import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../actions", () => ({ setTableLeaderboardVisibleAction: vi.fn() }));

import { TableLeaderboardToggle } from "../table-leaderboard-toggle";

describe("table leaderboard toggle", () => {
  it("renders the checked, labeled project checkbox", () => {
    const html = renderToStaticMarkup(<TableLeaderboardToggle visible />);

    expect(html).toContain('data-slot="checkbox"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("Show tables leaderboard");
  });
});
