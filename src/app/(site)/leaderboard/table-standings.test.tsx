import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TableLtaRing, TableStandingsPanel } from "./table-standings";

const rows = [
  { tableId: "a", name: "Alder", done: 3, dueSoFar: 4, fraction: 0.75, rank: 1, keepGoing: false },
  { tableId: "b", name: "Birch", done: 1, dueSoFar: 4, fraction: 0.25, rank: 2, keepGoing: true },
];

describe("table standings UI", () => {
  it("shows a readable ring for the student's own table even when the board is hidden", () => {
    const html = renderToStaticMarkup(<TableLtaRing row={rows[0]} />);
    expect(html).toContain("3 of 4 LTAs completed this term");
    expect(html).toContain("3 / 4");
  });

  it("ranks by LTAs run with friendly copy", () => {
    const html = renderToStaticMarkup(<TableStandingsPanel rows={rows} visible />);
    expect(html).toContain("Tables");
    expect(html).toContain("Alder");
    expect(html).toContain("Birch");
    expect(html).toContain("Keep going");
    expect(html).toContain("1 of 4 LTAs completed this term");
    expect(html).not.toMatch(/last place|loser|worst|hours/i);
  });

  it("hides the entire table leaderboard when the advisor turns it off", () => {
    expect(renderToStaticMarkup(<TableStandingsPanel rows={rows} visible={false} />)).toBe("");
  });
});
