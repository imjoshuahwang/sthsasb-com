import { describe, expect, it } from "vitest";
import { FAKE_PEOPLE, SEED_CLUBS } from "../seed/clubs";

// Issue #82: nothing real about minors on the public preview.


describe("seed clubs", () => {
  it("use only invented people and example.test emails", () => {
    for (const c of SEED_CLUBS) {
      for (const e of [c.clubEmail, c.submittedBy]) {
        if (e) expect(e).toMatch(/@example\.test$/);
      }
      for (const n of [c.advisor1, c.advisor2, ...c.presidentName.split(", ")]) {
        if (n) expect(FAKE_PEOPLE).toContain(n);
      }
    }
  });

  it("have valid, non-future calendar dates", () => {
    for (const c of SEED_CLUBS) {
      const d = new Date(c.createdAt);
      expect(Number.isNaN(d.getTime())).toBe(false);
      expect(d.toISOString().slice(0, 19) + "Z").toBe(c.createdAt);
      expect(d.getTime()).toBeLessThanOrEqual(Date.parse("2026-10-20T00:00:00Z"));
    }
  });
});
