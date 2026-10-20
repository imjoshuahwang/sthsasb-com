import { describe, expect, it } from "vitest";
import { dedupeBulkStudents } from "@/lib/bulk-hours";

describe("dedupeBulkStudents", () => {
  it("keeps one row per email so a bulk adjustment never double-awards", () => {
    const result = dedupeBulkStudents([
      { email: "a@stu.esuhsd.org", name: "A" },
      { email: " A@STU.esuhsd.org ", name: "A again" },
      { email: "b@stu.esuhsd.org", name: "B" },
      { email: "  ", name: "blank" },
    ]);
    expect(result).toEqual([
      { email: "a@stu.esuhsd.org", name: "A" },
      { email: "b@stu.esuhsd.org", name: "B" },
    ]);
  });
});
