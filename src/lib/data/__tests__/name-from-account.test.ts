import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { supabaseDb, setClientForTests } from "../supabase";
import { rosterOnWrite } from "./seed-roster";
import { createFakeSupabase } from "./fake-supabase";

// A caller can no longer choose the name a signup or hours entry is filed
// under: the data layer resolves it from the roster, then the account.
rosterOnWrite(mockDb);
const forged = { studentName: "Forged Name" };

describe("mock backend takes names from the account", () => {
  it("signUp and adjustHours ignore a forged studentName (roster beats account)", async () => {
    const o = await mockDb.createOpportunity({
      title: "T", description: "d", location: "l", category: "c",
      startsAt: "2031-01-01T10:00:00.000Z", endsAt: "2031-01-01T12:00:00.000Z",
      capacity: 3, hoursValue: 2, color: "#000", imageUrl: null, status: "open",
      publishAt: null, createdBy: "t", seriesId: null,
    } as never);
    await mockDb.createAccount({ email: "real@students.sths.org", name: "Real Account", passwordHash: "h", role: "student" });
    const su = await mockDb.signUp({ opportunityId: o.id, studentEmail: "real@students.sths.org", ...forged });
    expect(su.studentName).toBe("Real Account");
    const h = await mockDb.adjustHours({ studentEmail: "real@students.sths.org", hours: 1, actor: "t", ...forged });
    expect(h.studentName).toBe("Real Account");
  });
});

describe("supabase backend takes names from the account", () => {
  const fake = createFakeSupabase();
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("adjustHours goes through adjust_hours_bulk and files the entry under the name the RPC resolved", async () => {
    fake.respondWith((c) => {
      if (c.table === "adjust_hours_bulk") return { data: { inserted: 1 } };
      if (c.table === "hours_entries" && c.op === "select") {
        return { data: { id: "h1", student_email: "r@s.org", student_name: "Roster Name", hours: 1, note: "", source: "admin_manual", created_by: "t", created_at: new Date().toISOString() } };
      }
      return undefined;
    });
    const h = await supabaseDb.adjustHours({ studentEmail: "R@s.org", hours: 1, actor: "t", ...forged });
    expect(h.studentName).toBe("Roster Name");
    const [rpc] = fake.on("adjust_hours_bulk", "rpc");
    expect(rpc.payload).toMatchObject({ p_emails: ["R@s.org"], p_hours: 1, p_actor: "t" });
    expect(JSON.stringify(rpc.payload)).not.toContain("Forged Name");
    expect((rpc.payload as { p_batch_id: string }).p_batch_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(fake.calls.filter((c) => c.table === "hours_entries" && c.op !== "select")).toEqual([]);
    expect(fake.on("students")).toEqual([]);
    expect(fake.on("audit_log", "insert")[0].payload).toMatchObject({ action: "hours.adjust", entity_id: "h1" });
  });

  it("adjustHours turns a roster rejection into the shared roster error", async () => {
    fake.respondWith((c) => c.table === "adjust_hours_bulk"
      ? { error: { message: "Some students are not on the roster.", code: "GZ009", details: "x@s.org" } as never }
      : undefined);
    await expect(supabaseDb.adjustHours({ studentEmail: "x@s.org", hours: 1, actor: "t" })).rejects.toThrow(/roster/i);
  });

  it("signUp files the signup under the roster name, not a forged one", async () => {
    const opp = {
      id: "o1", title: "T", description: "d", location: "l", category: "c",
      starts_at: "2031-01-01T10:00:00.000Z", ends_at: "2031-01-01T12:00:00.000Z",
      capacity: 3, hours_value: 2, bonus_hours: 0, color: "#000", image_url: null, status: "open",
      publish_at: null, created_by: "t", series_id: null, event_id: null,
    };
    fake.respondWith((c) => {
      if (c.table === "opportunities" && c.op === "select") return { data: opp };
      if (c.table === "students" && c.op === "select") return { data: { name: "Roster Name" } };
      if (c.table === "signups" && c.op === "insert") return { data: { id: "s1" } };
      return undefined;
    });
    // Reading the resolved row back needs fixtures this test does not care about.
    await supabaseDb.signUp({ opportunityId: "o1", studentEmail: "r@s.org", ...forged }).catch(() => {});
    expect(fake.on("signups", "insert")[0].payload).toMatchObject({ student_name: "Roster Name" });
  });
});
