import { describe, expect, it } from "vitest";
import { badgeVariants } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";

describe("shared control performance contract", () => {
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
