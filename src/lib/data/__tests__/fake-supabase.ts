// Recording in-memory fake of the slice of the Supabase client the data layer
// uses. No network, no emulation of constraints/cascades: it records every
// from()/rpc()/auth call and answers with canned responses.
//   const fake = createFakeSupabase();
//   fake.respondWith((c) => c.table === "accounts" && c.op === "select" ? { data: {...} } : undefined);
//   setClientForTests(fake.client);
import type { SupabaseClient } from "@supabase/supabase-js";

export type FakeError = { message: string; code?: string };
export type FakeResult = { data?: unknown; error?: FakeError | null; count?: number | null };
export interface RecordedCall {
  kind: "from" | "rpc" | "auth";
  table: string; // table, rpc name, or auth method
  op: string; // select | insert | update | upsert | delete | rpc | <auth method>
  filters: { method: string; args: unknown[] }[];
  payload?: unknown;
}
export type Responder = (call: RecordedCall) => FakeResult | undefined;

const FILTERS = ["eq", "neq", "in", "is", "gt", "gte", "lt", "lte", "or", "like", "ilike", "not", "contains"];
const MODIFIERS = ["select", "order", "limit", "range"];

export function createFakeSupabase() {
  const calls: RecordedCall[] = [];
  const responders: Responder[] = [];
  const answer = (call: RecordedCall): { data: unknown; error: FakeError | null; count: number | null } => {
    for (const r of responders) {
      const res = r(call);
      if (res) return { data: res.data ?? null, error: res.error ?? null, count: res.count ?? null };
    }
    return { data: null, error: null, count: null };
  };

  function builder(call: RecordedCall) {
    calls.push(call);
    const settle = () => Promise.resolve(answer(call));
    const q: Record<string, unknown> = {};
    for (const m of FILTERS) q[m] = (...args: unknown[]) => { call.filters.push({ method: m, args }); return q; };
    for (const m of MODIFIERS) q[m] = (...args: unknown[]) => { call.filters.push({ method: m, args }); return q; };
    q.maybeSingle = settle;
    q.single = settle;
    q.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => settle().then(res, rej);
    return q;
  }

  const client = {
    from(table: string) {
      const start = (op: string, payload?: unknown) => builder({ kind: "from", table, op, filters: [], payload });
      return {
        select: (...args: unknown[]) => { const q = start("select"); (q.select as (...a: unknown[]) => unknown)(...args); return q; },
        insert: (payload: unknown) => start("insert", payload),
        update: (payload: unknown) => start("update", payload),
        upsert: (payload: unknown) => start("upsert", payload),
        delete: () => start("delete"),
      };
    },
    rpc(fn: string, args?: unknown) {
      return builder({ kind: "rpc", table: fn, op: "rpc", filters: [], payload: args });
    },
    auth: { admin: new Proxy({}, {
      get: (_t, method: string) => (...args: unknown[]) => {
        const call: RecordedCall = { kind: "auth", table: method, op: method, filters: [], payload: args };
        calls.push(call);
        return Promise.resolve(answer(call));
      },
    }) },
  } as unknown as SupabaseClient;

  return {
    client,
    calls,
    /** Later responders are consulted first; return undefined to fall through. */
    respondWith(r: Responder) { responders.unshift(r); },
    /** Calls recorded for one table/rpc, optionally narrowed to one op. */
    on(table: string, op?: string) { return calls.filter((c) => c.table === table && (!op || c.op === op)); },
    reset() { calls.length = 0; responders.length = 0; },
  };
}
