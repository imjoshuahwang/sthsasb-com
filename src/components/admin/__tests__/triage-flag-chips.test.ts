import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TriageDeck } from "../triage-deck";
import { TriageFlagChips } from "../triage-flag-chips";
import type { TriageCard } from "@/lib/types";

const request = (flags?: TriageCard["flags"]): TriageCard => ({
  id: "hours_request:r1",
  kind: "hours_request",
  question: "Approve 3h for Ada Lovelace?",
  context: "Food drive",
  meta: "+3h",
  yesLabel: "Approve",
  noLabel: "Deny",
  studentName: "Ada Lovelace",
  hours: 3,
  flags,
});

describe("TriageFlagChips", () => {
  it("shows a short text chip per flag inside a labelled group", () => {
    const html = renderToStaticMarkup(
      h(TriageFlagChips, { flags: ["duplicate", "large", "future_or_old", "no_shift_match"] }),
    );
    for (const label of ["Duplicate", "Large", "Date", "No shift"]) expect(html).toContain(`>${label}<`);
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="Flags"');
  });
  it("renders nothing for a clean card", () => {
    expect(renderToStaticMarkup(h(TriageFlagChips, { flags: undefined }))).toBe("");
    expect(renderToStaticMarkup(h(TriageFlagChips, { flags: [] }))).toBe("");
  });
});

describe("TriageDeck with flags", () => {
  const deck = (c: TriageCard) => renderToStaticMarkup(h(TriageDeck, { initialCards: [c], stackKind: "gatsby-suggestion" }));
  it("shows chips on a flagged card and none on a clean one", () => {
    expect(deck(request(["large"]))).toContain(">Large<");
    expect(deck(request())).not.toContain('aria-label="Flags"');
  });
  it("never disables approve on a flagged card", () => {
    const html = deck(request(["duplicate", "large"]));
    const approve = html.match(/<button[^>]*>\s*Approve\s*<\/button>/);
    expect(approve).not.toBeNull();
    expect(approve![0]).not.toMatch(/\sdisabled(=|\s|>)/);
  });
});
