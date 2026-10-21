import { describe, expect, it } from "vitest";
import { removalNoteError } from "../remove-signup-dialog";

describe("removalNoteError", () => {
  it("requires a non-blank note", () => {
    expect(removalNoteError("")).toMatch(/note/i);
    expect(removalNoteError("   ")).toMatch(/note/i);
    expect(removalNoteError("Event cancelled")).toBeUndefined();
  });
});
