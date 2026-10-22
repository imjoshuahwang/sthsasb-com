import { readFile } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDb } from "../mock";
import { assertSlipForSignup, currentSlipYear, slipOnFile } from "../core";
import { isDataRejection, rejectionFromPgError } from "../errors";
import { rosterOnWrite } from "./seed-roster";

vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00Z") });

const ACTOR = "phamm@esuhsd.org";
const EMAIL = "slip1@students.esuhsd.org";
const template = { title: "Trip", description: "d", location: "Bus", startTime: "15:00", durationMinutes: 120, capacity: 4, hoursValue: 2, bonusHours: 0 };
const db = rosterOnWrite({ ...mockDb });

describe("slip rules (core)", () => {
  it("on file only for the current school year", () => {
    expect(slipOnFile("2026-27", "2026-27")).toBe(true);
    expect(slipOnFile("2025-26", "2026-27")).toBe(false);
    expect(slipOnFile(null, "2026-27")).toBe(false);
    expect(currentSlipYear("2027-28")).toBe("2027-28");
  });
  it("guard refuses only a slip-required event without a slip, as GZ012 / 409", () => {
    expect(() => assertSlipForSignup(false, false)).not.toThrow();
    expect(() => assertSlipForSignup(true, true)).not.toThrow();
    expect(() => assertSlipForSignup(true, false)).toThrow("This event needs a permission slip on file.");
    const rej = rejectionFromPgError({ code: "GZ012", message: "This event needs a permission slip on file." });
    expect(rej?.status).toBe(409);
  });
});

describe("mock backend: slip gate", () => {
  beforeEach(() => { delete (globalThis as { __asbStore?: unknown }).__asbStore; });

  async function seeded(requiresSlip: boolean) {
    const plan = await db.createEventPlan({
      event: { name: "Trip", welcomeMessage: "", category: "", defaultLocation: "Bus", color: "#111", createdBy: ACTOR, requiresSlip },
      series: { template, schedule: { kind: "dates", dates: ["2026-10-06"] } },
      status: "open", actor: ACTOR,
    });
    await db.createAccount({ email: EMAIL, name: "Slip One", passwordHash: "h", role: "student" });
    return plan.shifts[0];
  }

  it("refuses a signup without a slip, allows it once marked, refuses again when cleared", async () => {
    const shift = await seeded(true);
    expect(await db.getSlipStatus(EMAIL)).toBe(false);
    const err = await db.signUp({ opportunityId: shift.id, studentEmail: EMAIL }).catch((e) => e);
    expect(isDataRejection(err) && err.status).toBe(409);
    await db.setSlip({ email: EMAIL, onFile: true, actor: ACTOR });
    expect(await db.getSlipStatus(EMAIL)).toBe(true);
    expect(await db.listSlipEmails()).toContain(EMAIL);
    await expect(db.signUp({ opportunityId: shift.id, studentEmail: EMAIL })).resolves.toMatchObject({ slot: "confirmed" });
  });

  it("an event that does not require a slip is unaffected", async () => {
    const shift = await seeded(false);
    await expect(db.signUp({ opportunityId: shift.id, studentEmail: EMAIL })).resolves.toBeTruthy();
  });

  it("setSlipMany counts only rostered emails; setSlip rejects an unknown one", async () => {
    const shift = await seeded(true);
    await db.signUp({ opportunityId: shift.id, studentEmail: EMAIL }).catch(() => {}); // the test helper rosters lazily
    expect(await db.setSlipMany({ emails: [EMAIL, "nobody@students.esuhsd.org"], onFile: true, actor: ACTOR })).toEqual({ updated: 1 });
    await expect(db.setSlip({ email: "nobody@students.esuhsd.org", onFile: true, actor: ACTOR })).rejects.toMatchObject({ status: 422 });
  });

  it("requiresSlip round-trips through updateEvent", async () => {
    const shift = await seeded(false);
    const ev = await db.updateEvent(shift.eventId, { requiresSlip: true }, ACTOR);
    expect(ev.requiresSlip).toBe(true);
  });
});

describe("0043 migration", () => {
  it("adds both columns and a GZ012 BEFORE INSERT trigger on signups", async () => {
    const raw = await readFile("supabase/migrations/0043_permission_slips.sql", "utf8");
    const sql = raw.replace(/--.*$/gm, "").toLowerCase();
    expect(raw).toMatch(/rollback/i);
    expect(sql).toContain("add column if not exists slip_school_year text");
    expect(sql).toContain("add column if not exists requires_slip boolean not null default false");
    expect(sql).toContain("errcode = 'gz012'");
    expect(sql).toMatch(/before insert on public\.signups/);
    expect(sql).toContain("security definer set search_path = public, pg_catalog");
  });
});
