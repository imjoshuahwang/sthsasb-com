import type { DataAPI } from "../index";

// Cross-domain calls (triage resolving an hours request, hours adjusting from a
// triage card) go through the composed API so they stay overridable in tests.
// Importing supabaseDb from ../supabase would make a cycle; supabase.ts binds
// the composed object here once instead.
let bound: DataAPI | null = null;

export function bindSupabaseDb(api: DataAPI): void {
  bound = api;
}

export function db(): DataAPI {
  if (!bound) throw new Error("supabaseDb is not bound; import it from data/supabase");
  return bound;
}
