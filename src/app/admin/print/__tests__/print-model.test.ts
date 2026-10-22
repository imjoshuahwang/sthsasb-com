import { describe, expect, it } from "vitest";
import { gradePages } from "../print-model";

describe("gradePages", () => {
  it("groups by grade ascending, ungraded last, names sorted", () => {
    const pages = gradePages([
      { name: "Zed", gradeLevel: 10, total: 1 },
      { name: "Amy", gradeLevel: 10, total: 2 },
      { name: "Bo", gradeLevel: null, total: 0 },
      { name: "Cy", gradeLevel: 9, total: 3 },
    ]);
    expect(pages.map((p) => p.grade)).toEqual([9, 10, null]);
    expect(pages[1].rows.map((r) => r.name)).toEqual(["Amy", "Zed"]);
  });
});
