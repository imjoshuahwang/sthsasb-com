import { describe, expect, it } from "vitest";
import { WALK_IN_MIN_QUERY, walkInMessage } from "../walk-in-search";

describe("walk-in search", () => {
  it("searches from 3 characters", () => {
    expect(WALK_IN_MIN_QUERY).toBe(3);
  });

  it("says whether the signup was created", () => {
    expect(walkInMessage("Ana Tran", true, 2)).toBe("Ana Tran added as a walk-in — +2h.");
    expect(walkInMessage("Ana Tran", false, 2)).toBe("Ana Tran attended — +2h.");
  });
});
