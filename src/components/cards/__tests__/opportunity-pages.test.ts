import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("home and shift page structure", () => {
  it("home shows the hours strip only for a signed-in student", () => {
    const home = read("src/app/(site)/page.tsx");
    expect(home).toMatch(/session\?\.role === "student"\s*\?\s*<HoursStrip/);
    expect(home).toContain("getHours");
  });
  it("shift page is dl rows with BackLink and a sticky sign-up bar", () => {
    const page = read("src/app/(site)/o/[id]/page.tsx");
    expect(page).toContain("<dl");
    expect(page).toContain("BackLink");
    expect(page).toContain("sticky bottom-0");
    expect(page).not.toContain("rounded-xl border border-border bg-card");
  });
});
