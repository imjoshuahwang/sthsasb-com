import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BestNextShift } from "../best-next-shift";

describe("Best next shift", () => {
  it("shows the on-track state when the target is met", () => {
    expect(renderToStaticMarkup(<BestNextShift shifts={[]} gap={0} />)).toContain("You&#x27;re on track");
  });

  it("offers the ranked list behind one control", () => {
    const html = renderToStaticMarkup(<BestNextShift shifts={[]} gap={2} />);
    expect(html).toContain("Best next shift");
    expect(html).toContain('aria-expanded="false"');
  });
});
