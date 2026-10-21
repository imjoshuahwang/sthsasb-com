import { describe, expect, it } from "vitest";
import { supabaseDb } from "../supabase";
import { describeBackendContract } from "./contract/backend-contract";
import { assertLocalSupabaseUrl } from "./contract/local-supabase-guard";

// Opt-in: only `npm run test:contract-db` sets SUPABASE_CONTRACT_DB=1 and
// points the env at a throwaway local Supabase. Plain `npm test` skips it.
const enabled = process.env.SUPABASE_CONTRACT_DB === "1";

if (enabled) {
  // Throws at collection time (before any query) if the URL is not loopback.
  assertLocalSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  describeBackendContract("supabase (local)", () => supabaseDb);
} else {
  describe.skip("DataAPI contract: supabase (local)", () => {
    it("runs only via npm run test:contract-db", () => {});
  });
}

describe("local supabase guard", () => {
  it("accepts loopback URLs", () => {
    expect(assertLocalSupabaseUrl("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
    expect(assertLocalSupabaseUrl("http://localhost:54321")).toBe("http://localhost:54321");
  });
  it("throws for non-local or missing URLs", () => {
    for (const bad of ["https://abc.supabase.co", "http://127.0.0.1.evil.com", "http://evil.com/localhost", "", undefined]) {
      expect(() => assertLocalSupabaseUrl(bad)).toThrow(/non-local/);
    }
  });
});
