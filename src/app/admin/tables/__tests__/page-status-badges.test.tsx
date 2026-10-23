import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/data", () => ({ db: {
  listTables: async () => [{ id: "table-1", name: "Team One" }],
  listTableSummaries: async () => [], listLtaRecords: async () => [],
  listStudents: async () => [], listLtaRota: async () => [],
  listLtaSkipDates: async () => [],
  listLtaPlans: async () => [
    { tableId: "table-1", weekStart: "2026-10-19", ltaDate: "2026-10-23", overdue: true, plan: null, recap: null },
    { tableId: "table-1", weekStart: "2026-10-26", ltaDate: "2026-10-30", overdue: false, plan: null, recap: null },
  ],
} }));
vi.mock("@/lib/data/core", () => ({ pacificToday: () => "2026-10-22" }));
vi.mock("@/lib/data/core/tables", () => ({ weekKeyOf: () => "2026-10-19" }));
vi.mock("../grid-model", () => ({
  termWeeks: () => ["2026-10-19"], upcomingWeeks: () => ["2026-10-26"],
  buildLtaGrid: () => [], buildRotaRows: () => [],
}));
vi.mock("@/components/admin/tables-board", () => ({ TablesBoard: () => null }));

import AdminTablesPage from "../page";

it("shows styled overdue and missing-plan badges in the advisor table view", async () => {
  const html = renderToStaticMarkup(await AdminTablesPage());
  expect(html).toMatch(/class="[^"]*bg-daisy\/30[^"]*">Plan overdue<\/span>/);
  expect(html).toMatch(/class="[^"]*border-border[^"]*">No plan<\/span>/);
});
