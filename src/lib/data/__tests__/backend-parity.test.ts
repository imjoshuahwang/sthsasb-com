import { describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { supabaseDb } from "../supabase";

// tests/mock-invariants.test.mjs runs under plain node, which cannot resolve
// the extensionless imports inside the split backend directories, so its
// arity check skips. Vitest resolves them, so the check runs here instead.
describe("backend parity", () => {
  it("mockDb and supabaseDb declare the same arity for every method", () => {
    const mock = mockDb as unknown as Record<string, unknown>;
    const supa = supabaseDb as unknown as Record<string, unknown>;
    const diffs = Object.keys(mock)
      .filter((n) => typeof mock[n] === "function" && typeof supa[n] === "function")
      .map((n) => [n, (mock[n] as () => void).length, (supa[n] as () => void).length])
      .filter(([, a, b]) => a !== b);
    expect(diffs).toEqual([]);
  });
});
