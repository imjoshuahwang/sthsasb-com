import { describe, expect, it } from "vitest";
import { announcementDomId, newAnnouncementIds } from "../announcements-model";

describe("announcement ids", () => {
  it("derives a DOM id from the record id only", () => {
    expect(announcementDomId("abc")).toBe("announcement-abc");
  });
  it("finds new items by id, even when two share the same body", () => {
    expect(newAnnouncementIds(["1"], [{ id: "2" }, { id: "1" }])).toEqual(["2"]);
    expect(newAnnouncementIds(null, [{ id: "1" }])).toEqual([]);
  });
});
