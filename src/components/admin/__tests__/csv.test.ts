import { describe, expect, it } from "vitest";
import { toCsv } from "../csv";

describe("toCsv formula guard", () => {
  it.each(["=1+1", "+1", "-1x", "@SUM", "\tcmd", "\rcmd"])("neutralises %j", (v) => {
    const cell = toCsv([{ a: v }]).split("\n").slice(1).join("\n");
    expect(cell.replace(/^"/, "").startsWith("'")).toBe(true);
  });

  it("quotes cells containing a carriage return", () => {
    expect(toCsv([{ a: "x\ry" }])).toBe('a\n"x\ry"');
  });

  it("leaves numbers alone", () => {
    expect(toCsv([{ a: -2 }])).toBe("a\n-2");
  });
});
