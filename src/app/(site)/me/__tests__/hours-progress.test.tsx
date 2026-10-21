import { renderToStaticMarkup } from "react-dom/server";
import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HoursProgress } from "../hours-progress";

describe("HoursProgress", () => {
  it("is a progressbar with aria values and a spoken label", () => {
    const html = renderToStaticMarkup(<HoursProgress total={17} goal={25} />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="17"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="25"');
    expect(html).toContain('aria-valuetext="17 of 25 hours, 8 to go"');
  });
});

describe("(site) boundaries", () => {
  it("has loading and error files", () => {
    expect(existsSync(new URL("../../loading.tsx", import.meta.url))).toBe(true);
    expect(existsSync(new URL("../../error.tsx", import.meta.url))).toBe(true);
  });
});
