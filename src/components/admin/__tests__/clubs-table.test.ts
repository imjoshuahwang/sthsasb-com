import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminClubsTable } from "@/components/admin/clubs-table";
import type { ClubSubmission } from "@/lib/types";

const club = {
  id: "c1",
  clubName: "Robotics",
  category: "STEM",
  advisor1: "Ms. Lee",
  advisor2: "",
  presidentName: "Sam Ro",
  presidentPhone: "408-555-0100",
  presidentEmail: "sam@example.com",
  clubEmail: "",
  socialHandle: "",
  meetingSchedule: "Wednesdays at lunch",
  meetingLocation: "Room 105",
  schoolYear: "2026-27",
  submittedBy: "sam@example.com",
} as unknown as ClubSubmission;

describe("AdminClubsTable", () => {
  const html = renderToStaticMarkup(createElement(AdminClubsTable, { clubs: [club] }));

  it("renders a stacked row list for phones and keeps the table for wider screens", () => {
    expect(html).toMatch(/<ul[^>]*data-testid="club-stack"[^>]*class="[^"]*md:hidden|<ul[^>]*class="[^"]*md:hidden[^"]*"[^>]*data-testid="club-stack"/);
    expect(html).toMatch(/<div[^>]*class="hidden [^"]*md:block/);
  });

  it("shows the contact details inside the stacked row", () => {
    const stack = html.split('data-testid="club-stack"')[1].split("</ul>")[0];
    expect(stack).toContain("Robotics");
    expect(stack).toContain("Wednesdays at lunch");
    expect(stack).toContain("408-555-0100");
  });
});
