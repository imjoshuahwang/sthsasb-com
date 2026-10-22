import { describe, expect, it } from "vitest";
import { gradePages } from "../print-model";

describe("gradePages", () => {
  it("groups by grade ascending, ungraded last, names sorted", () => {
    const pages = gradePages([
      { email: "zed@x.org", name: "Zed", gradeLevel: 10, total: 1 },
      { email: "amy@x.org", name: "Amy", gradeLevel: 10, total: 2 },
      { email: "bo@x.org", name: "Bo", gradeLevel: null, total: 0 },
      { email: "cy@x.org", name: "Cy", gradeLevel: 9, total: 3 },
    ]);
    expect(pages.map((p) => p.grade)).toEqual([9, 10, null]);
    expect(pages[1].rows.map((r) => r.name)).toEqual(["Amy", "Zed"]);
  });

  it("keeps same-name students as distinct rows with unique emails", () => {
    const [page] = gradePages([
      { email: "a1@x.org", name: "Sam Lee", gradeLevel: 9, total: 1 },
      { email: "a2@x.org", name: "Sam Lee", gradeLevel: 9, total: 2 },
    ]);
    expect(new Set(page.rows.map((r) => r.email)).size).toBe(2);
  });
});
