import { describe, expect, it } from "vitest";
import { schoolTimeOf, schoolWallClockToInstant } from "@/lib/opportunities/schedule";
import { buildIcs, escapeIcsText, foldIcsLine, icsUtc, type IcsEvent } from "../ics";
import { hashCalendarToken, newCalendarToken } from "../token";

const NOW = new Date("2027-01-05T08:00:00Z");

function event(over: Partial<IcsEvent> = {}): IcsEvent {
  return {
    uid: "shift-1@sthsasb.com", title: "Setup", description: "", location: "",
    startsAt: "2027-01-10T23:00:00.000Z", endsAt: "2027-01-11T01:00:00.000Z", status: "CONFIRMED", ...over,
  };
}

/** Undo folding, as a calendar app does, then pull one property out. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "");
const prop = (ics: string, name: string) => unfold(ics).split("\r\n").filter((l) => l.startsWith(`${name}:`));

describe("buildIcs", () => {
  it("uses CRLF everywhere and wraps a VCALENDAR", () => {
    const ics = buildIcs([event()], { name: "Gatsby hours", now: NOW });
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VEVENT\r\nEND:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("renders an empty feed as a valid calendar", () => {
    const ics = buildIcs([], { name: "Gatsby hours", now: NOW });
    expect(ics).not.toContain("BEGIN:VEVENT");
    expect(ics).toContain("END:VCALENDAR");
  });

  it("writes stable UID, DTSTAMP, and omits empty optional fields", () => {
    const a = buildIcs([event()], { name: "n", now: NOW });
    const b = buildIcs([event()], { name: "n", now: NOW });
    expect(a).toBe(b);
    expect(prop(a, "UID")).toEqual(["UID:shift-1@sthsasb.com"]);
    expect(prop(a, "DTSTAMP")).toEqual(["DTSTAMP:20270105T080000Z"]);
    expect(prop(a, "DESCRIPTION")).toEqual([]);
    expect(prop(a, "LOCATION")).toEqual([]);
  });

  it("marks waitlisted shifts tentative", () => {
    expect(prop(buildIcs([event({ status: "TENTATIVE" })], { name: "n", now: NOW }), "STATUS")).toEqual(["STATUS:TENTATIVE"]);
  });

  it("keeps the school wall clock on both sides of a DST change (2027-03-14)", () => {
    const pst = schoolWallClockToInstant("2027-03-13", "15:00");
    const pdt = schoolWallClockToInstant("2027-03-14", "15:00");
    const ics = buildIcs(
      [
        event({ uid: "a", startsAt: pst.toISOString(), endsAt: new Date(pst.getTime() + 7_200_000).toISOString() }),
        event({ uid: "b", startsAt: pdt.toISOString(), endsAt: new Date(pdt.getTime() + 7_200_000).toISOString() }),
      ],
      { name: "n", now: NOW },
    );
    const [before, after] = prop(ics, "DTSTART");
    expect(before).toBe("DTSTART:20270313T230000Z"); // 15:00 PST = UTC-8
    expect(after).toBe("DTSTART:20270314T220000Z"); // 15:00 PDT = UTC-7
    for (const line of [before, after]) {
      const utc = line.slice("DTSTART:".length).replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/, "$1-$2-$3T$4:$5:$6Z");
      expect(schoolTimeOf(utc)).toBe("15:00");
    }
  });

  it("keeps the school wall clock across the fall-back change (2026-11-01)", () => {
    const pdt = schoolWallClockToInstant("2026-10-31", "15:00");
    const pst = schoolWallClockToInstant("2026-11-01", "15:00");
    expect(icsUtc(pdt)).toBe("20261031T220000Z");
    expect(icsUtc(pst)).toBe("20261101T230000Z");
  });
});

describe("escapeIcsText", () => {
  it("escapes backslash, semicolon, comma, and newlines", () => {
    expect(escapeIcsText("a\\b;c,d\ne\r\nf")).toBe("a\\\\b\\;c\\,d\\ne\\nf");
  });

  it("escapes inside the rendered event", () => {
    const ics = buildIcs([event({ title: "Cups, plates; napkins", description: "Bring\nhelp" })], { name: "n", now: NOW });
    expect(prop(ics, "SUMMARY")).toEqual(["SUMMARY:Cups\\, plates\\; napkins"]);
    expect(prop(ics, "DESCRIPTION")).toEqual(["DESCRIPTION:Bring\\nhelp"]);
  });
});

describe("foldIcsLine", () => {
  const octets = (s: string) => new TextEncoder().encode(s).length;

  it("leaves short lines alone", () => {
    expect(foldIcsLine("SUMMARY:short")).toBe("SUMMARY:short");
  });

  it("folds ASCII at 75 octets and unfolds back to the original", () => {
    const line = `DESCRIPTION:${"x".repeat(300)}`;
    const folded = foldIcsLine(line);
    const physical = folded.split("\r\n");
    expect(physical.length).toBeGreaterThan(1);
    for (const p of physical) expect(octets(p)).toBeLessThanOrEqual(75);
    for (const p of physical.slice(1)) expect(p.startsWith(" ")).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
  });

  it("never splits a multi-byte character", () => {
    const line = `SUMMARY:${"é€😀".repeat(60)}`;
    const folded = foldIcsLine(line);
    for (const p of folded.split("\r\n")) expect(octets(p)).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(line);
    expect(folded).not.toContain("�");
  });
});

describe("calendar token", () => {
  it("is URL-safe, unique, and hashes to 32 bytes deterministically", () => {
    const t = newCalendarToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newCalendarToken()).not.toBe(t);
    expect(hashCalendarToken(t)).toHaveLength(32);
    expect(hashCalendarToken(t)).toEqual(hashCalendarToken(t));
    expect(hashCalendarToken(t)).not.toEqual(hashCalendarToken(`${t}x`));
  });
});
