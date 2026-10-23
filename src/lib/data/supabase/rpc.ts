import { DataRejection, rosterFkRejection } from "../errors";
import { mapPostgresError } from "../core";
import { NotFoundError } from "../core";

type RpcResult = PromiseLike<{ data: unknown; error: { code?: string; message: string; details?: string | null } | null }>;

/** Settles a migration-0023 RPC (pass `sb.rpc("name", args)` with a literal
 *  name so the schema contract can check it) and maps its raised errors to the
 *  exact rejections the mock throws (same status, same message). */
export async function callRpc<T>(call: RpcResult, fn: string, signupId?: string): Promise<T> {
  const { data, error } = await call;
  if (error) {
    if (rosterFkRejection(error)) throw rosterFkRejection(error);
    if (error.code === "GZ013") throw mapPostgresError(error)!;
    if (/on the waitlist/.test(error.message)) throw new DataRejection(409, error.message);
    if (signupId && /signup is gone/.test(error.message)) throw new NotFoundError(`signup ${signupId} not found`);
    // Series reconciliation raises plain messages the mock throws verbatim.
    if (/^(series not found|opportunity not found|That shift does not belong to this event\.)$/.test(error.message)) throw new Error(error.message);
    throw new Error(`${fn} failed: ${error.message}`);
  }
  return data as T;
}
