import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== "__tests__") walk(p, out);
    } else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}
const files = walk(join(process.cwd(), "src"));

describe("Daisy foundation", () => {
  it("loads Inter Tight and Jost, light only, title template, skip link", () => {
    const layout = read("src/app/layout.tsx");
    expect(layout).toContain("Inter_Tight");
    expect(layout).toContain("Jost");
    expect(layout).toContain("template");
    expect(layout).toContain('href="#main"');
    expect(layout).not.toContain("ThemeProvider");
  });
  it("globals.css carries Daisy tokens and utilities, no dark theme", () => {
    const css = read("src/app/globals.css");
    for (const t of ["--meadow-light", "--forest", "--daisy", "--saints", "--font-display", "@utility transition-ui", "@utility focus-ring", ".label", ".hit"]) expect(css).toContain(t);
    expect(css).not.toMatch(/^\.dark\s*\{/m);
  });
  it("has no dark: classes, next-themes, or theme files", () => {
    expect(existsSync("src/components/theme-provider.tsx")).toBe(false);
    expect(existsSync("src/components/theme-toggle.tsx")).toBe(false);
    for (const f of files) {
      const s = readFileSync(f, "utf8");
      expect(s, f).not.toMatch(/\bdark:/);
      expect(s, f).not.toContain("next-themes");
    }
  });
  it("has no hex colours outside globals.css", () => {
    // Opportunity colours are stored user data (picker palette, mock rows, demo row), not styling.
    const data = /opportunity-colors\.ts$|mock\/store\.ts$|admin-experience\.tsx$/;
    for (const f of files.filter((f) => !data.test(f))) expect(readFileSync(f, "utf8"), f).not.toMatch(/#[0-9a-fA-F]{6}\b/);
  });
  it("ships the error pages and primitives", () => {
    for (const p of ["src/app/global-error.tsx", "src/app/error.tsx", "src/app/not-found.tsx",
      "src/components/shell/back-link.tsx", "src/components/shell/status-screen.tsx",
      "src/components/shell/rule-skeleton.tsx", "src/components/ui/filter-bar.tsx"]) expect(existsSync(p), p).toBe(true);
  });
  it("nav items support section labels and /o/* marks its parent active", async () => {
    expect(read("src/lib/nav.ts")).toContain("section?:");
    const { isNavActive } = await import("@/components/shell/nav-active");
    expect(isNavActive("/o/abc", { href: "/", label: "x", icon: "x", matchPrefixes: ["/o/"] })).toBe(true);
    expect(isNavActive("/me", { href: "/", label: "x", icon: "x", matchPrefixes: ["/o/"] })).toBe(false);
  });
});
