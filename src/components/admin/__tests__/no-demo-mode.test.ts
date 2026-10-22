import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : files(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("staff components", () => {
  it("have no demo-mode branch (previews run on the mock backend)", () => {
    const hits = files(join(process.cwd(), "src/components"))
      .concat(files(join(process.cwd(), "src/app/admin")))
      .filter((f) => /\bdemo(?:[-_ ]?mode)?\b|useDemo|DEMO_/i.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
