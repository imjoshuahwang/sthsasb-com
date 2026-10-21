import { describe, expect, it } from "vitest";
import { feedbackFor } from "../use-admin-action";

describe("feedbackFor", () => {
  it("maps results to a tone and message", () => {
    expect(feedbackFor({ ok: true, data: undefined }, "Saved.")).toEqual({ tone: "success", message: "Saved." });
    expect(feedbackFor({ ok: false, error: "Incorrect password." }, "Saved.")).toEqual({ tone: "error", message: "Incorrect password." });
  });
});
