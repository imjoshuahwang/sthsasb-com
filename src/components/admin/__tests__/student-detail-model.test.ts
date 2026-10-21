import { describe, expect, it } from "vitest";
import { MIN_PASSWORD_LENGTH, STUDENT_DETAIL_SECTIONS, hoursPreview, passwordError } from "../student-detail-model";

describe("hoursPreview", () => {
  it("shows current -> new total", () => {
    expect(hoursPreview(14.5, "2")).toBe("14.5h → 16.5h");
    expect(hoursPreview(14.5, "-1.5")).toBe("14.5h → 13h");
  });
  it("is null for empty, zero or junk input", () => {
    expect(hoursPreview(14.5, "")).toBeNull();
    expect(hoursPreview(14.5, "0")).toBeNull();
    expect(hoursPreview(14.5, "abc")).toBeNull();
  });
  it("avoids float noise", () => {
    expect(hoursPreview(0.1, "0.2")).toBe("0.1h → 0.3h");
  });
});

describe("passwordError", () => {
  it("uses the shared minimum", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8);
    expect(passwordError("1234567")).toMatch(/8 characters/);
    expect(passwordError("12345678")).toBeNull();
  });
});

describe("section order", () => {
  it("puts add-hours first and danger last", () => {
    expect(STUDENT_DETAIL_SECTIONS[0]).toBe("add-hours");
    expect(STUDENT_DETAIL_SECTIONS.at(-1)).toBe("danger");
  });
});
