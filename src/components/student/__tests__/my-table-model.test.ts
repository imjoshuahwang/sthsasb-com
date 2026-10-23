import { describe, expect, it } from "vitest";
import { myTableView } from "../my-table-model";

describe("myTableView", () => {
  it("renders nothing without a table", () => {
    expect(myTableView(null)).toBeNull();
  });

  it("names the table, lists members and labels the week's LTA", () => {
    const base = { id: "t1", name: "Table 3", memberNames: ["Alex Tran", "Sam Lee"] };
    expect(myTableView({ ...base, doneThisWeek: false })).toEqual({
      name: "Table 3", members: "Alex Tran, Sam Lee", ltaDone: false, ltaLabel: "Not yet",
    });
    expect(myTableView({ ...base, doneThisWeek: true })).toMatchObject({ ltaDone: true, ltaLabel: "Done" });
  });
});
