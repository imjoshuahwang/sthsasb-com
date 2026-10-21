import { describe, expect, it } from "vitest";
import { CLUB_SCHOOL_YEAR } from "@/app/(site)/clubs/club-form-schema";
import {
  CLUB_FIELDS,
  describedBy,
  errorId,
  firstErrorField,
  shortSchoolYear,
} from "@/components/clubs/club-form-model";

describe("club form model", () => {
  it("links an invalid field to its error element only when there is an error", () => {
    expect(errorId("clubName")).toBe("clubName-error");
    expect(describedBy("clubName", "Enter the club's full name.")).toBe("clubName-error");
    expect(describedBy("clubName", undefined)).toBeUndefined();
  });

  it("picks the first invalid field in form order, not object order", () => {
    expect(firstErrorField({ meetingLocation: "x", presidentEmail: "y" })).toBe("presidentEmail");
    expect(firstErrorField({})).toBeNull();
    expect(firstErrorField(undefined)).toBeNull();
  });

  it("sets autocomplete on every field, with the right tokens on contact fields", () => {
    const by = Object.fromEntries(CLUB_FIELDS.map((f) => [f.name, f.autoComplete]));
    expect(by.presidentName).toBe("name");
    expect(by.presidentPhone).toBe("tel");
    expect(by.presidentEmail).toBe("email");
    expect(CLUB_FIELDS.every((f) => f.autoComplete)).toBe(true);
  });

  it("derives the short year label from the single school-year constant", () => {
    expect(shortSchoolYear("2026-27")).toBe("26-27");
    expect(shortSchoolYear(CLUB_SCHOOL_YEAR)).toBe(CLUB_SCHOOL_YEAR.slice(2));
  });
});
