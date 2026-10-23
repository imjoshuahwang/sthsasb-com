import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({
  getMyTable: vi.fn(), getNextLtaForMember: vi.fn(), getTableStandings: vi.fn(),
}));
vi.mock("@/lib/data", () => ({ db: data }));
import { MyTableCards, MyTableSection } from "../my-table-cards";

const table = { id: "t1", name: "Alder", memberNames: ["Sam"], doneThisWeek: true };
const row = { tableId: "t1", name: "Alder", done: 2, dueSoFar: 3, fraction: 2 / 3, rank: 1, keepGoing: false };

describe("My table ring", () => {
  it("shows own completion in the My table card", () => {
    const html = renderToStaticMarkup(<MyTableCards table={table} standing={row} />);
    expect(html).toContain("My table");
    expect(html).toContain("2 of 3 LTAs completed this term");
  });

  it("reads the student's own standing even with leaderboard hidden", async () => {
    data.getMyTable.mockResolvedValue(table);
    data.getNextLtaForMember.mockResolvedValue(null);
    data.getTableStandings.mockResolvedValue({ leaderboardVisible: false, rows: [row] });
    const html = renderToStaticMarkup(await MyTableSection({ email: "sam@students.esuhsd.org" }));
    expect(html).toContain("2 of 3 LTAs completed this term");
    expect(data.getMyTable).toHaveBeenCalledWith("sam@students.esuhsd.org");
  });
});
