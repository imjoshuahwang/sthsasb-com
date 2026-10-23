import { describe, expect, it } from "vitest";
import { addStandardRoles, buildPlanShifts, emptyDraft, previewSchedule } from "../planner-model";

describe("event-day role planning", () => {
  it("adds editable Homecoming roles and saves each role with its own capacity", () => {
    const draft = addStandardRoles({
      ...emptyDraft("2026-10-16"),
      name: "Homecoming",
      eventKind: "homecoming",
      dates: ["2026-10-16"],
    });
    const edited = {
      ...draft,
      roles: draft.roles.map((role) => role.title === "Tickets" ? { ...role, capacity: 3 } : role),
    };

    expect(edited.roles.map((role) => role.title)).toEqual(["Setup", "Tickets", "Chaperone", "Teardown"]);
    expect(previewSchedule(edited).occurrences).toHaveLength(4);
    expect(buildPlanShifts(edited).shifts?.find((shift) => shift.template.title === "Tickets"))
      .toMatchObject({ template: { capacity: 3 }, startsAt: "2026-10-16T23:00:00.000Z" });
  });

  it("keeps Prom staffing off campus by default", () => {
    const draft = addStandardRoles({ ...emptyDraft("2026-05-15"), eventKind: "prom" });
    expect(draft.roles.map((role) => role.title)).toEqual(["Ticket table", "Send-off"]);
    expect(draft.roles.map((role) => role.location)).toEqual(["Off campus", "Off campus"]);
  });
});
