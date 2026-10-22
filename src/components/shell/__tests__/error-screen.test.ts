import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("shared error screen", () => {
  it.each(["src/app/error.tsx", "src/app/(site)/error.tsx", "src/app/admin/error.tsx"])("%s renders ErrorScreen", (p) => {
    const src = read(p);
    expect(src).toContain('from "@/components/shell/error-screen"');
    expect(src).toContain("<ErrorScreen");
    expect(src).not.toContain("StatusScreen");
  });
  it("offers retry and a way home", () => {
    const src = read("src/components/shell/error-screen.tsx");
    expect(src).toContain("retry()");
    expect(src).toContain("homeHref");
    expect(src).toContain("reference={error.digest}");
  });
});
