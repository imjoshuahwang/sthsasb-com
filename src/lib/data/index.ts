// The single data interface for sthsasb.com. Server-side only.
// Agent B: implement SupabaseDataAPI with this exact interface and switch the
// `db` export on process.env.DATA_BACKEND === "supabase". Do not change shapes.

import type { AccountsAPI } from "./api/accounts";
import type { OpportunitiesAPI } from "./api/opportunities";
import type { EventsAPI } from "./api/events";
import type { SeriesAPI } from "./api/series";
import type { SignupsAPI } from "./api/signups";
import type { HoursAPI } from "./api/hours";
import type { ClubsAPI } from "./api/clubs";
import type { TriageAPI } from "./api/triage";
import type { AdminAPI } from "./api/admin";

export interface DataAPI extends
  AccountsAPI,
  OpportunitiesAPI,
  EventsAPI,
  SeriesAPI,
  SignupsAPI,
  HoursAPI,
  ClubsAPI,
  TriageAPI,
  AdminAPI {}

/**
 * Which backend serves every read and write. A typo used to fall through to
 * the in-memory mock, so a production deploy with `DATA_BACKEND=supabse`
 * would boot fine, look fine, and lose every write on the next cold start.
 * Now an unrecognized value refuses to start, and production must say which
 * backend it wants rather than inheriting the dev default.
 */
function selectBackend(): "mock" | "supabase" {
  const raw = process.env.DATA_BACKEND;
  const value = (raw ?? "").trim().toLowerCase();

  if (value === "supabase") return "supabase";
  if (value === "mock") {
    // Vercel previews (VERCEL_ENV=preview, NODE_ENV=production) may run the
    // mock as a click-through demo; the production deployment never may.
    if (process.env.VERCEL_ENV === "production") {
      throw new Error(
        'DATA_BACKEND=mock is refused on the Vercel production deployment (VERCEL_ENV=production). Set DATA_BACKEND=supabase; mock is for local dev and preview deployments only.',
      );
    }
    return "mock";
  }
  if (value === "") {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        'DATA_BACKEND is not set. Production must set it explicitly to "supabase" (or "mock" on a Vercel preview) — refusing to default to the in-memory mock.',
      );
    }
    return "mock";
  }
  throw new Error(
    `DATA_BACKEND must be "mock" or "supabase" (got ${JSON.stringify(raw)}).`,
  );
}

// A typo is a typo at compile time too, so it fails the build rather than
// waiting for a request. Only the "unset in production" branch has to be
// deferred, because `next build` itself runs with NODE_ENV=production and
// would otherwise refuse to build on any machine without the variable set.
{
  const eager = (process.env.DATA_BACKEND ?? "").trim().toLowerCase();
  if (eager !== "" && eager !== "supabase") {
    if (eager !== "mock" || process.env.VERCEL_ENV === "production") selectBackend();
  }
}

let resolved: Promise<DataAPI> | null = null;

/** Imports only the chosen backend, so the mock seed (and its fake roster)
 *  never ships in a Supabase-backed bundle and Supabase code never loads for
 *  the mock. */
function backend(): Promise<DataAPI> {
  if (!resolved) {
    const name = selectBackend();
    resolved = (name === "supabase"
      ? import("./supabase").then((m) => m.supabaseDb)
      : import("./mock").then((m) => m.mockDb));
  }
  return resolved;
}

/**
 * Resolved on first use rather than at import, for the build reason above. A
 * production server started with DATA_BACKEND unset therefore throws on the
 * first request that touches data — loudly, in the logs — instead of quietly
 * serving the in-memory mock and losing every write on the next cold start.
 *
 * Every DataAPI member is async, so the proxy returns a function that awaits
 * the lazily imported backend and then calls the real method with `this` bound.
 */
export const db: DataAPI = new Proxy({} as DataAPI, {
  get(_t, prop: string | symbol) {
    if (typeof prop === "symbol" || prop === "then") return undefined;
    return async (...args: unknown[]) => {
      const impl = (await backend()) as unknown as Record<string, (...a: unknown[]) => unknown>;
      return impl[prop](...args);
    };
  },
});

export { displayName } from "../students";
