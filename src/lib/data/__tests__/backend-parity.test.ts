import { describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { supabaseDb } from "../supabase";

// tests/mock-invariants.test.mjs runs under plain node, which cannot resolve
// the extensionless imports inside the split backend directories, so the
// arity check moved here, where vitest resolves them.
describe("backend parity", () => {
  it("mockDb and supabaseDb declare the same arity for every method", () => {
    const mock = mockDb as unknown as Record<string, unknown>;
    const supa = supabaseDb as unknown as Record<string, unknown>;
    const diffs = Object.keys(mock)
      .filter((n) => typeof mock[n] === "function" && typeof supa[n] === "function")
      .map((n) => [n, (mock[n] as () => void).length, (supa[n] as () => void).length])
      .filter(([, a, b]) => a !== b);
    // Arity is a weak but real signal: a method that takes an options bag on one
    // backend and positional args on the other is a caller-visible divergence.
    expect(diffs, "name, mock arity, supabase arity").toEqual([]);
  });

  it("mockDb and supabaseDb expose the identical method key set", () => {
    expect(Object.keys(supabaseDb).sort()).toEqual(Object.keys(mockDb).sort());
  });
});
