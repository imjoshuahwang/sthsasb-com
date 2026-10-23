import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0043_notifications.sql"), "utf8").replace(/^\s*--.*$/gm, "");
const fn = (name: string) => sql.slice(sql.indexOf(`function public.${name}`), sql.indexOf("$$;", sql.indexOf(`function public.${name}`)));

describe("0043 notifications (#155)", () => {
  it("is service_role only with RLS on", () => {
    expect(sql).toContain("alter table public.notifications enable row level security");
    expect(sql).toContain("revoke all on public.notifications from public, anon, authenticated");
    expect(sql).toContain("grant select, insert, update, delete on public.notifications to service_role");
  });
  it("cascades from the roster so the student purge removes them", () => {
    expect(sql).toContain("references public.roster(email) on delete cascade");
    const purge = readFileSync(resolve(process.cwd(), "supabase/migrations/0030_roster_identity.sql"), "utf8");
    const body = purge.slice(purge.indexOf("create or replace function public.permanently_delete_student("));
    expect(body.slice(0, body.indexOf("$$;", body.indexOf("as $$")))).toContain("delete from public.roster where email = v_email;");
    expect(sql).not.toContain("function public.permanently_delete_student");
  });
  it("writes inside the promotion and triage-resolution transactions", () => {
    const cancel = fn("cancel_signup");
    expect(cancel).toMatch(/promoted_at = now\(\) where id = v_head;\s*insert into public\.notifications/);
    expect(cancel).toContain("'promoted'");
    const triage = fn("resolve_triage_credit_decision");
    expect(triage).toContain("'hours_approved'");
    expect(triage).toContain("'hours_denied'");
    expect(triage.indexOf("insert into public.notifications")).toBeLessThan(triage.indexOf("elsif p_card_id like 'att:%'"));
  });
  it("re-revokes both replaced functions from anon/authenticated", () => {
    expect(sql).toContain("revoke all on function public.cancel_signup(uuid, text, boolean, text, text) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.resolve_triage_credit_decision(text, text, text, text) to service_role");
  });
});
