import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { supabaseDb, setClientForTests } from "../supabase";
import { ROSTER_MISSING_MESSAGE, isDataRejection } from "../errors";
import { createFakeSupabase } from "./fake-supabase";

// #254: accounts.ts and audit.ts reach signups, hours_entries, students and
// roster only through SECURITY DEFINER RPCs, so the email move is one transaction.
const fake = createFakeSupabase();
const WRITE_OPS = ["insert", "update", "upsert", "delete"];
const GUARDED = ["signups", "hours_entries", "students", "roster"];
const profile = { email: "Kid@Students.Esuhsd.Org", name: "Kid", gradeLevel: 10 as const, studentId: "12345678", asbPeriod: "P4", officerScope: "none" as const, officerRole: null, actor: "a" };

function directGuardedWrites() {
  return fake.calls.filter((c) => c.kind === "from" && GUARDED.includes(c.table) && WRITE_OPS.includes(c.op));
}

describe("accounts RPC writes (#254)", () => {
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("source has no direct write to a guarded table", () => {
    for (const f of ["accounts.ts", "audit.ts"]) {
      const src = readFileSync(resolve(process.cwd(), "src/lib/data/supabase", f), "utf8");
      expect(src).not.toMatch(/\.from\("(signups|hours_entries|students|roster)"\)\s*\.(insert|update|upsert|delete)\(/);
    }
  });

  it("renameStudentEmail is one change_account_email call, no table writes", async () => {
    await supabaseDb.renameStudentEmail({ oldEmail: " Old@Students.Esuhsd.Org", newEmail: "New@Students.Esuhsd.Org ", actor: "admin" });
    expect(fake.on("change_account_email")).toHaveLength(1);
    expect(fake.on("change_account_email")[0].payload).toEqual({
      p_from: "old@students.esuhsd.org", p_to: "new@students.esuhsd.org", p_actor: "admin",
    });
    expect(fake.calls.filter((c) => c.kind === "from" && WRITE_OPS.includes(c.op))).toEqual([]);
  });

  it("renameStudentEmail to the same address is a no-op", async () => {
    await supabaseDb.renameStudentEmail({ oldEmail: "a@x.org", newEmail: "A@x.org", actor: "admin" });
    expect(fake.calls).toEqual([]);
  });

  it("renameStudentEmail surfaces missing (404) and taken (409) as rejections", async () => {
    fake.respondWith((c) => c.table === "change_account_email"
      ? { error: { code: "GZ009", message: "No account found for that email." } as never } : undefined);
    const missing = await supabaseDb.renameStudentEmail({ oldEmail: "a@x.org", newEmail: "b@x.org", actor: "admin" }).catch((e) => e);
    expect(isDataRejection(missing) && missing.status).toBe(404);
    expect(missing.message).toBe("No account found for that email.");
    fake.reset();
    fake.respondWith((c) => c.table === "change_account_email"
      ? { error: { code: "GZ013", message: "An account with that email already exists." } as never } : undefined);
    const taken = await supabaseDb.renameStudentEmail({ oldEmail: "a@x.org", newEmail: "b@x.org", actor: "admin" }).catch((e) => e);
    expect(isDataRejection(taken) && taken.status).toBe(409);
    expect(taken.message).toBe("An account with that email already exists.");
  });

  it("setStudentProfile and setStudentGrade go through upsert_student_profile", async () => {
    await supabaseDb.setStudentProfile(profile);
    await supabaseDb.setStudentGrade({ email: "kid@students.esuhsd.org", name: "Kid", gradeLevel: null, actor: "a" });
    const calls = fake.on("upsert_student_profile");
    expect(calls).toHaveLength(2);
    expect(calls[0].payload).toEqual({
      p_email: "kid@students.esuhsd.org", p_name: "Kid", p_if_rostered: false,
      p_fields: { grade_level: 10, student_id: "12345678", asb_period: "P4", officer_scope: "none", officer_role: null },
    });
    expect(calls[1].payload).toEqual({
      p_email: "kid@students.esuhsd.org", p_name: "Kid", p_if_rostered: false, p_fields: { grade_level: null },
    });
    expect(directGuardedWrites()).toEqual([]);
  });

  it("a roster FK failure on the profile RPC keeps the friendly message", async () => {
    fake.respondWith((c) => c.table === "upsert_student_profile"
      ? { error: { code: "23503", message: 'violates foreign key constraint "students_email_roster_fkey"' } as never } : undefined);
    await expect(supabaseDb.setStudentProfile(profile)).rejects.toThrow(ROSTER_MISSING_MESSAGE);
  });

  it("createAccount and setAccountName sync the directory via the RPC, skipping non-roster emails", async () => {
    fake.respondWith((c) => c.table === "accounts" && c.op === "insert"
      ? { data: { email: "k@x.org", name: "K", role: "student", password_hash: "h", session_generation: 1, status: "active", created_at: "t", updated_at: "t" } } : undefined);
    await supabaseDb.createAccount({ email: "K@x.org", name: "K", passwordHash: "h", role: "student" });
    await supabaseDb.setAccountName({ email: "k@x.org", name: "Kay", actor: "a" });
    const calls = fake.on("upsert_student_profile");
    expect(calls.map((c) => c.payload)).toEqual([
      { p_email: "k@x.org", p_name: "K", p_if_rostered: true, p_fields: {} },
      { p_email: "k@x.org", p_name: "Kay", p_if_rostered: true, p_fields: {} },
    ]);
    expect(directGuardedWrites()).toEqual([]);
  });
});
