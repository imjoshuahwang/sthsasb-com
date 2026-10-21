import { describe, expect, it } from "vitest";
import { OPPORTUNITY_COLORS, DEFAULT_OPPORTUNITY_COLOR } from "../opportunity-colors";

describe("opportunity colours", () => {
  it("map onto Daisy tokens, never raw colours", () => {
    expect(OPPORTUNITY_COLORS.length).toBe(8);
    for (const c of OPPORTUNITY_COLORS) expect(c.value).toMatch(/^var\(--[a-z0-9-]+\)$/);
    expect(OPPORTUNITY_COLORS.map((c) => c.value)).toContain(DEFAULT_OPPORTUNITY_COLOR);
  });
});
