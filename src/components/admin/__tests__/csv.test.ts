import { describe, expect, it } from "vitest";
import { todayStamp, toCsv, withBom } from "../csv";

describe("download shape", () => {
  it("todayStamp is the Pacific date at 17:30 Pacific (already tomorrow in UTC)", () => {
    expect(todayStamp(new Date("2026-10-22T00:30:00Z"))).toBe("2026-10-21");
    expect(todayStamp(new Date("2026-01-15T01:30:00Z"))).toBe("2026-01-14");
  });

  it("withBom starts with the UTF-8 BOM", () => {
    expect(withBom("a\n1").charCodeAt(0)).toBe(0xfeff);
    expect(withBom("a\n1").slice(1)).toBe("a\n1");
  });
});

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
