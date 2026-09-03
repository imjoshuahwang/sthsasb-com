import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { badgeVariants } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { OpportunityWithCounts } from "@/lib/types";

vi.mock("@/components/cards/signup-button", () => ({
  SignupButton: () => null,
}));

import { OpportunityCard } from "../opportunity-card";

function opportunityWithImage(): OpportunityWithCounts {
  return {
    id: "browser-image",
    eventId: "browser-event",
    title: "Image loading contract",
    description: "Verifies the card's browser-facing image attributes.",
    location: "Room 101",
    category: "Events",
    startsAt: "2099-09-15T22:00:00.000Z",
    endsAt: "2099-09-16T00:00:00.000Z",
    capacity: 8,
    hoursValue: 2,
    bonusHours: 0,
    color: "#123456",
    imageUrl: "/gatsby-logo.png",
    status: "open",
    createdBy: "advisor@example.com",
    createdAt: "2026-09-01T00:00:00.000Z",
    confirmedCount: 0,
    waitlistCount: 0,
    spotsLeft: 8,
  };
}

describe("opportunity card browser performance contract", () => {
  it("reserves the image region while asking the browser to load and decode asynchronously", () => {
    const markup = renderToStaticMarkup(createElement(OpportunityCard, {
      opportunity: opportunityWithImage(),
      hasSession: false,
      existingSignup: null,
      returnTo: "/",
    }));

    expect(markup).toContain('style="height:25%;background-color:#123456"');
    expect(markup).toContain('src="/gatsby-logo.png"');
    expect(markup).toContain('loading="lazy"');
    expect(markup).toContain('decoding="async"');
  });

  it("keeps shared controls off transition-all", () => {
    expect(buttonVariants()).toContain(
      "transition-[color,background-color,border-color,box-shadow,transform]",
    );
    expect(badgeVariants()).toContain(
      "transition-[color,background-color,border-color,box-shadow]",
    );
    expect(buttonVariants()).not.toContain("transition-all");
    expect(badgeVariants()).not.toContain("transition-all");
  });
});
