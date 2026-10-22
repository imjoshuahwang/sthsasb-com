import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { mapPostgresError } from "../core";
import { DataRejection } from "../errors";

let cached: SupabaseClient | null = null;

/** Test seam: inject an in-memory fake client (or null to reset). */
export function setClientForTests(fake: SupabaseClient | null): void {
  cached = fake;
}

export function client(): SupabaseClient {
  if (cached) return cached;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "DATA_BACKEND=supabase but NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY " +
      "are not set. Fill them in .env.local (see docs/data-backend.md).",
    );
  }
  cached = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return cached;
}

/** Maps a delete_* RPC failure: GZ010 (history exists) is a 409 refusal with
 *  the counts in its message, same text as the mock; anything else is a failure. */
/** A direct table write that failed: the capacity CHECK (GZ006) and the other
 *  rejections the mock throws become DataRejections, anything else a plain Error. */
export function writeFailure(what: string, error: { code?: string; message: string }): Error {
  return mapPostgresError(error) ?? new Error(`${what} failed: ${error.message}`);
}

export function rpcFailure(what: string, error: { code?: string; message: string }): Error {
  return error.code === "GZ010" ? new DataRejection(409, error.message) : new Error(`${what} failed: ${error.message}`);
}
