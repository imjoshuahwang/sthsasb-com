import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0047_calendar_tokens.sql"), "utf8").replace(/--.*$/gm, "").toLowerCase();

describe("0043 calendar_tokens migration (#205)", () => {
  it("stores only a 32-byte hash, one active token per student", () => {
    expect(sql).toContain("token_hash  bytea not null unique check (octet_length(token_hash) = 32)");
    expect(sql).toContain("on public.calendar_tokens (email) where revoked_at is null");
    expect(sql).not.toMatch(/\btoken\s+text/);
  });

  it("belongs to the roster identity table, not accounts (#141)", () => {
    expect(sql).toContain("email       text not null references public.roster (email) on update cascade on delete cascade");
    expect(sql).not.toContain("public.accounts");
    expect(sql).toContain("from public.roster where email = v_email for update");
  });

  it("is service_role only: RLS on, anon/authenticated revoked (#171)", () => {
    expect(sql).toContain("alter table public.calendar_tokens enable row level security");
    expect(sql).toContain("revoke all on table public.calendar_tokens from public, anon, authenticated");
    expect(sql).toContain("grant all on table public.calendar_tokens to service_role");
    expect(sql).toContain("revoke all on function public.issue_calendar_token(text, bytea, text) from public, anon, authenticated");
    expect(sql).toContain("grant execute on function public.issue_calendar_token(text, bytea, text) to service_role");
    expect(sql).not.toMatch(/grant [^;]* to (anon|authenticated|public)/);
  });

  it("issues atomically under the roster row lock, as a pinned security definer", () => {
    expect(sql).toContain("security definer");
    expect(sql).toContain("set search_path = public, pg_catalog");
    expect(sql).toContain("for update");
    expect(sql).toContain("set revoked_at = v_now");
  });
});
