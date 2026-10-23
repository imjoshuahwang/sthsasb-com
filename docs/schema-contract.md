# Offline Supabase schema contract

`npm run schema:check` uses the TypeScript compiler API to inspect every direct `.from()` and `.rpc()` call in `src/lib/data/supabase.ts`. Static single-quoted, double-quoted, and no-substitution template-literal names are supported. Dynamic names fail closed with a source location. The resulting relation/RPC set is compared with the sole canonical manifest in `src/lib/data/database-contract.ts`; `supabase/schema-contract.json` contains only supplementary migration/manual-type invariants.

`npm run schema:generate` creates an isolated temporary Supabase project on ports `61321`–`61329`, disables the seed, applies all migrations with a fresh `db reset`, and writes `src/lib/data/database.types.ts` from that database. `npm run schema:types:check` repeats that process and fails unless its output exactly matches the committed artifact. Both commands use only local Docker and the pinned `supabase` development dependency; they never link to or contact a hosted project. The Release Gate runs both checks.

`src/lib/data/database-contract.ts` is the single authoritative application relation/RPC contract and makes that contract satisfy the generated `Database` table/function keys at type-check time. The AST check independently makes the direct calls in `supabase.ts` equal that contract, so a schema type change or new direct relation/RPC cannot merely coexist with the generated artifact.

This is not a PostgreSQL interpreter or a hosted-release proof. Runtime RLS behavior, the hosted ledger, and arbitrary SQL semantics still require disposable behavior tests and the controlled-release procedure. The isolated generation deliberately disables the currently separate seed/reset fixture, and it must be regenerated after the approved Wave-1 migration baseline changes.

Migration 0026 (request limits, #97) adds `hours_requests` CHECKs (`hours <= 24`, `char_length(justification) <= 1000`, both `NOT VALID` so existing rows are untouched) and a `BEFORE INSERT` trigger capping a student at 5 pending requests. The same limits are enforced in `src/lib/data` for both backends.

Migration 0027 adds two read-only service-role RPCs, `leaderboard_students` (per-person earned hour totals, summed in SQL) and `active_signup_counts` (active signups per opportunity), so the leaderboard and board never page every hours or signup row. Signup and cancel actions revalidate the public board and leaderboard tags stale-while-revalidate (`revalidateTag(tag, "max")`).

Migration 0047 (one check-in per phone, #186) adds `signups.checkin_device` with a partial unique index on `(opportunity_id, checkin_device)`, and service-role RPCs `check_in_atomic` (student path, raises `GZ013`) and `clear_checkin_device` (staff, audited). Staff marking via `set_attendance_atomic` never reads the device.
