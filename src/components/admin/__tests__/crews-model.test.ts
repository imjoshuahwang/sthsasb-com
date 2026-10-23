import { describe, expect, it } from "vitest";
import { buildPractice, parseEmails, type PracticeForm } from "../crews-model";

const form: PracticeForm = {
  title: " Skit practice ", spot: " Room 803 ", startTime: "15:30", durationMinutes: "60", hoursValue: "1.5",
  weekdays: [3, 1], startsOn: "2027-03-01", endsOn: "2027-03-31",
};

describe("parseEmails", () => {
  it("splits on commas, spaces and lines, lowercases and dedupes", () => {
    expect(parseEmails("A@x.org, b@x.org\nA@X.org;  c@x.org ")).toEqual(["a@x.org", "b@x.org", "c@x.org"]);
    expect(parseEmails("  ")).toEqual([]);
  });
});

describe("buildPractice", () => {
  it("builds a weekly schedule with a trimmed spot and sorted weekdays", () => {
    expect(buildPractice(form)).toEqual({
      input: {
        template: { title: "Skit practice", location: "Room 803", startTime: "15:30", durationMinutes: 60, hoursValue: 1.5 },
        schedule: { kind: "weekly", interval: 1, weekdays: [1, 3], startsOn: "2027-03-01", endsOn: "2027-03-31" },
      },
    });
  });

  it.each([
    [{ spot: " " }, "Where do they meet? Enter the practice spot."],
    [{ title: "" }, "Give the practice a title."],
    [{ weekdays: [] }, "Pick at least one weekday."],
    [{ durationMinutes: "0" }, "Enter the length in minutes."],
    [{ hoursValue: "-1" }, "Enter the hours each practice is worth."],
    [{ endsOn: "2027-02-01" }, "The last date is before the first."],
    [{ startsOn: "" }, "Pick a first and last date."],
  ])("names the problem for %j", (patch, error) => {
    expect(buildPractice({ ...form, ...patch })).toEqual({ error });
  });
});
