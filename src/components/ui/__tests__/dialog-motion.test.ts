import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const motionCss = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8");

describe("dialog motion", () => {
  it("keeps the popup centered while its open and close animation owns translate", () => {
    expect(motionCss).toContain("@keyframes motion-dialog-enter");
    expect(motionCss).toContain("translate: -50% calc(-50% + 4px)");
    expect(motionCss).toContain("translate: -50% -50%");
    expect(motionCss).toContain(".motion-dialog-content[data-open] { animation: motion-dialog-enter");
    expect(motionCss).toContain(".motion-dialog-content[data-closed] { animation: motion-dialog-enter");
  });
});
