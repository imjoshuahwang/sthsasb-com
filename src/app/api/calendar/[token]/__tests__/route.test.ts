import { beforeEach, describe, expect, it } from "vitest";
import { hashCalendarToken, newCalendarToken } from "@/lib/calendar-feed/token";
import { db as mockDb } from "@/lib/data";
import { seedMockRoster } from "@/lib/data/__tests__/seed-roster";


import { GET } from "../route";

const EMAIL = "feed.student@students.esuhsd.org";
const ACTOR = "phamm@esuhsd.org";
const call = (token: string) => GET(new Request(`http://localhost/api/calendar/${token}`), { params: Promise.resolve({ token }) });

async function shift(title: string, date: string, time = "15:00") {
  const plan = await mockDb.createEventPlan({
    event: { name: title, welcomeMessage: "", category: "", defaultLocation: "Room 803, east wing", color: "#111", createdBy: ACTOR },
    series: {
      template: { title, description: "Bring water; wear closed shoes", location: "Room 803, east wing", startTime: time, durationMinutes: 120, capacity: 1, hoursValue: 2, bonusHours: 0 },
      schedule: { kind: "dates", dates: [date] },
    },
    status: "open", actor: ACTOR,
  });
  return plan.shifts[0];
}

describe("GET /api/calendar/[token]", () => {
  beforeEach(() => { delete (globalThis as { __asbStore?: unknown }).__asbStore; });

  async function feed() {
    seedMockRoster(EMAIL);
    const token = newCalendarToken();
    await mockDb.issueCalendarToken({ email: EMAIL, tokenHash: hashCalendarToken(token), actor: EMAIL });
    return token;
  }

  it("serves the student's signed-up shifts as text/calendar with correct DST times", async () => {
    const token = await feed();
    const winter = await shift("Winter setup", "2027-03-13");
    const spring = await shift("Spring setup", "2027-03-14");
    const other = await shift("Not mine", "2027-03-15");
    await mockDb.signUp({ opportunityId: spring.id, studentEmail: EMAIL });
    await mockDb.signUp({ opportunityId: winter.id, studentEmail: EMAIL });

    const res = await call(`${token}.ics`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("cache-control")).toContain("no-store");
    const body = await res.text();
    expect(body).toContain("\r\n");
    expect(body.indexOf("Winter setup")).toBeLessThan(body.indexOf("Spring setup"));
    expect(body).toContain("DTSTART:20270313T230000Z"); // 15:00 PST
    expect(body).toContain("DTSTART:20270314T220000Z"); // 15:00 PDT
    expect(body).toContain("LOCATION:Room 803\\, east wing");
    expect(body).toContain("DESCRIPTION:Bring water\\; wear closed shoes");
    expect(body).toContain(`UID:shift-${winter.id}@sthsasb.com`);
    expect(body).not.toContain("Not mine");
    expect(other.id).toBeTruthy();
  });

  it("works without the .ics suffix and lists a waitlisted shift as tentative", async () => {
    const token = await feed();
    const full = await shift("Full shift", "2027-04-01");
    seedMockRoster("first@students.esuhsd.org", "87654321");
    await mockDb.signUp({ opportunityId: full.id, studentEmail: "first@students.esuhsd.org" });
    await mockDb.signUp({ opportunityId: full.id, studentEmail: EMAIL });

    const body = await (await call(token)).text();
    expect(body).toContain("SUMMARY:Full shift (waitlist)");
    expect(body).toContain("STATUS:TENTATIVE");
  });

  it("serves an empty calendar for a student with no signups", async () => {
    const token = await feed();
    const res = await call(token);
    expect(res.status).toBe(200);
    expect(await res.text()).not.toContain("BEGIN:VEVENT");
  });

  it("returns an identical bare 404 for unknown and revoked tokens", async () => {
    const old = await feed();
    const fresh = newCalendarToken();
    await mockDb.issueCalendarToken({ email: EMAIL, tokenHash: hashCalendarToken(fresh), actor: EMAIL });

    const revoked = await call(`${old}.ics`);
    const unknown = await call(`${newCalendarToken()}.ics`);
    const empty = await call(".ics");
    for (const res of [revoked, unknown, empty]) {
      expect(res.status).toBe(404);
      expect(res.headers.get("content-type")).not.toContain("calendar");
    }
    expect(await revoked.text()).toBe(await unknown.text());
    expect((await call(fresh)).status).toBe(200);
  });
});
