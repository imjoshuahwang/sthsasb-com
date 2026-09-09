import { afterEach, describe, expect, it } from "vitest";
import {
  PLANNER_DRAFT_STORAGE_KEY,
  clearPlannerDraftRecovery,
  createPlannerDraftRecoveryPersistence,
  emptyDraft,
  previewSchedule,
  readPlannerDraftRecovery,
  restorePlannerDraftRecovery,
  serializePlannerDraftRecovery,
  writePlannerDraftRecovery,
} from "../planner-model";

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


describe("browser-local planner recovery", () => {
  const recovery = {
    draft: {
      ...emptyDraft("2026-09-03"),
      name: "Homecoming setup",
      welcomeMessage: "Bring gloves.",
      kind: "weekly" as const,
      startsOn: "2026-09-03",
      endsOn: "2026-09-24",
      weekdays: [2, 4],
      description: "Set up the gym.",
      capacity: 12,
    },
    step: 2,
  };

  it("round-trips a versioned draft and preserves the schedule preview", () => {
    const restored = restorePlannerDraftRecovery(serializePlannerDraftRecovery(recovery));

    expect(restored).toEqual(recovery);
    expect(previewSchedule(restored!.draft)).toEqual(previewSchedule(recovery.draft));
  });

  it("ignores malformed, stale, and unsafe saved payloads", () => {
    expect(restorePlannerDraftRecovery("not json")).toBeNull();
    expect(restorePlannerDraftRecovery(JSON.stringify({ version: 0, ...recovery }))).toBeNull();
    expect(restorePlannerDraftRecovery(JSON.stringify({
      version: 1,
      ...recovery,
      draft: { ...recovery.draft, startsOn: "2026-02-30" },
    }))).toBeNull();
    expect(restorePlannerDraftRecovery(JSON.stringify({
      version: 1,
      ...recovery,
      draft: { ...recovery.draft, startTime: "99:99" },
    }))).toBeNull();
  });

  it("only restores a saved later step when its earlier requirements remain valid", () => {
    const missingDetails = {
      ...recovery,
      draft: { ...recovery.draft, name: "" },
    };
    const invalidPreview = {
      ...recovery,
      draft: { ...recovery.draft, kind: "dates" as const, dates: [] },
    };

    expect(restorePlannerDraftRecovery(serializePlannerDraftRecovery(missingDetails))?.step).toBe(0);
    expect(restorePlannerDraftRecovery(serializePlannerDraftRecovery(invalidPreview))?.step).toBe(1);
  });

  it("does not let a queued stale persistence write recreate a successful-save clear", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };
    const persistence = createPlannerDraftRecoveryPersistence();

    // This models Review -> immediate successful save: React has scheduled an
    // effect for this recovery, but the server result clears first.
    expect(persistence.persist(storage, recovery)).toBe(true);
    expect(persistence.clear(storage)).toBe(true);
    expect(persistence.persist(storage, recovery)).toBe(false);
    expect(readPlannerDraftRecovery(storage)).toBeNull();

    // The one stale effect is consumed; later ordinary edits still persist.
    expect(persistence.persist(storage, { ...recovery, step: 1 })).toBe(true);
    expect(readPlannerDraftRecovery(storage)?.step).toBe(1);
  });

  it("writes, reads, and clears recovery without making storage failures fatal", () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };

    expect(writePlannerDraftRecovery(storage, recovery)).toBe(true);
    expect(values.has(PLANNER_DRAFT_STORAGE_KEY)).toBe(true);
    expect(readPlannerDraftRecovery(storage)).toEqual(recovery);
    expect(clearPlannerDraftRecovery(storage)).toBe(true);
    expect(readPlannerDraftRecovery(storage)).toBeNull();

    const brokenStorage = {
      getItem: () => { throw new Error("private browsing"); },
      setItem: () => { throw new Error("private browsing"); },
      removeItem: () => { throw new Error("private browsing"); },
    };
    expect(readPlannerDraftRecovery(brokenStorage)).toBeNull();
    expect(writePlannerDraftRecovery(brokenStorage, recovery)).toBe(false);
    expect(clearPlannerDraftRecovery(brokenStorage)).toBe(false);
  });
});
