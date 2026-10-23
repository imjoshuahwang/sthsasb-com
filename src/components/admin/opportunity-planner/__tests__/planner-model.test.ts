import { afterEach, describe, expect, it } from "vitest";
import { emptyDraft, previewSchedule } from "../planner-model";

const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

describe("planner schedule preview", () => {
  it("keeps occurrence dates and school-wall-clock instants aligned outside the school timezone", () => {
    process.env.TZ = "Pacific/Apia";
    const draft = {
      ...emptyDraft("2026-09-03"),
      name: "Late setup",
      dates: ["2026-09-03", "2026-09-04"],
      startTime: "23:30",
      durationMinutes: 120,
    } as ReturnType<typeof emptyDraft>;

    const preview = previewSchedule(draft);

    expect(preview.error).toBeNull();
    expect(preview.dates).toEqual(["2026-09-03", "2026-09-04"]);
    expect(preview.occurrences.map(({ date }) => date)).toEqual(preview.dates);
    expect(preview.occurrences[0]).toMatchObject({
      startsAt: "2026-09-04T06:30:00.000Z",
      endsAt: "2026-09-04T08:30:00.000Z",
    });
  });
});

describe("planner draft", () => {
  it("defaults to no permission slip", () => {
    expect(emptyDraft("2026-09-03").requiresSlip).toBe(false);
  });
});
