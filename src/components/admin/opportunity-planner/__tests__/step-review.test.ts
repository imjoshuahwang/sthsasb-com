import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { emptyDraft, previewSchedule } from "../planner-model";
import { StepReview } from "../step-review";

const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe("StepReview", () => {
  it("renders the school date and time when the host uses a different timezone", () => {
    process.env.TZ = "Pacific/Apia";
    const draft = {
      ...emptyDraft("2026-09-03"),
      name: "Late setup",
      dates: ["2026-09-03"],
      startTime: "23:30",
      durationMinutes: 120,
    } as ReturnType<typeof emptyDraft>;
    const preview = previewSchedule(draft);

    const html = renderToStaticMarkup(createElement(StepReview, { draft, preview }));

    expect(html).toContain("Thu, Sep 3, 2026");
    expect(html).toContain("11:30 PM–1:30 AM");
  });
});
