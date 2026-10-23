import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("home and shift page structure", () => {
  it("home shows hours progress only for a signed-in student", () => {
    const home = read("src/app/(site)/page.tsx");
    expect(home).toMatch(/isStudent\s*\?\s*\(\s*<div[^>]*>\s*<HoursProgress/);
    expect(home).toContain("getHours");
  });
  it("home puts the streak line and goal celebration in the hours progress slot, student only", () => {
    const home = read("src/app/(site)/page.tsx");
    expect(home).toMatch(/<HoursProgress[^>]*>[\s\S]*<StreakLine[\s\S]*<GoalCelebration[\s\S]*<\/HoursProgress>/);
    expect(home).toContain("isStudent ? await loadStudentStreak(");
    expect(read("src/app/(site)/me/page.tsx")).toContain("loadStudentStreak(");
  });
  it("home puts the pace line first in the hours progress slot, fed by the stored grading periods and the ledger", () => {
    const home = read("src/app/(site)/page.tsx");
    expect(home).toMatch(/<HoursProgress[^>]*>\s*<PaceLine periods=\{gradingPeriodsOf\(settings\)\} entries=\{hours\.entries\} \/>/);
  });
  it("shift page is dl rows with BackLink and a sticky sign-up bar", () => {
    const page = read("src/app/(site)/o/[id]/page.tsx");
    expect(page).toContain("<dl");
    expect(page).toContain("BackLink");
    expect(page).toContain("sticky bottom-0");
    expect(page).not.toContain("rounded-xl border border-border bg-card");
  });
});
