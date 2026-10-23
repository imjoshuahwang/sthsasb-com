import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Contract (#164): UI code takes color from the Daisy tokens in globals.css, never from raw hex,
// color functions or Tailwind's raw palette. Token files and the planner's event-color palette are exempt.

const ROOT = join(import.meta.dirname, "..", "..", "..");
const EXEMPT = new Set(["src/app/globals.css", "src/components/admin/opportunity-palette.json"]);
// bg-white/bg-black allowlist: QR codes need a pure scan background, overlays dim with black.
const PURE_OK = new Set([
  "src/app/admin/checkin/[id]/qr-display.tsx",
  "src/components/admin/calendar-qr-dialog.tsx",
  "src/components/ui/dialog.tsx",
  "src/app/global-error.tsx",
]);
const PURE = /\bbg-(?:white|black)\b/;

const RULES: Array<[string, RegExp]> = [
  ["quoted hex literal", /["'`]#[0-9a-fA-F]{3,8}["'`]/],
  ["arbitrary hex class", /-\[#[0-9a-fA-F]{3,8}/],
  ["color function", /\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch)\(/],
  [
    "raw palette class",
    /-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-(?:50|[1-9]00|950)\b/,
  ],
];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" ? [] : sources(p);
    return /\.(tsx?|css)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe("Daisy tokens only (#164)", () => {
  it("has no raw colors in src/components or src/app", () => {
    const hits: string[] = [];
    for (const file of [...sources(join(ROOT, "src/components")), ...sources(join(ROOT, "src/app"))]) {
      const rel = relative(ROOT, file);
      if (EXEMPT.has(rel)) continue;
      readFileSync(file, "utf8").split("\n").forEach((line, i) => {
        for (const [name, re] of RULES) if (re.test(line)) hits.push(`${rel}:${i + 1} ${name}`);
        if (PURE.test(line) && !PURE_OK.has(rel)) hits.push(`${rel}:${i + 1} bg-white/bg-black`);
      });
    }
    expect(hits).toEqual([]);
  });
});
