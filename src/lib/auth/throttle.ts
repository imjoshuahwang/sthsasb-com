import "server-only";
import { createHmac } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import ipaddr from "ipaddr.js";
import { emitOperationalEvent } from "@/lib/ops/events";

export type ThrottleScope = "signin" | "register";
export const THROTTLED_MESSAGE = "Too many attempts. Try again in 15 minutes.";
type TrustedAddress = string & { readonly __trustedAddress: unique symbol };
type ReserveResult = { allowed: true } | { allowed: false; reason: "limited" | "untrusted" | "store" };
const MOCK_ADDRESS = "192.0.2.1";
const memoryBuckets = new Map<string, { count: number; window: number; expires: number }>();
const PROD_HOSTS = (env: NodeJS.ProcessEnv) => (env.AUTH_THROTTLE_VERCEL_HOSTS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const mockAllowed = (env: NodeJS.ProcessEnv) => env.NODE_ENV === "test" || (env.NODE_ENV !== "production" && env.DATA_BACKEND === "mock");

function normalizeAddress(value: string): TrustedAddress | undefined {
  if (!value || value.length > 45 || value.trim() !== value || /[^\x21-\x7e]|[\s,\[\]"'%]/.test(value)) return undefined;
  try {
    const parsed = ipaddr.process(value);
    if (parsed.range() !== "unicast") return undefined;
    return parsed.toString() as TrustedAddress;
  } catch { return undefined; }
}
export function resolveTrustedClientAddress(headers: Headers, env = process.env): TrustedAddress | undefined {
  if (mockAllowed(env)) return MOCK_ADDRESS as TrustedAddress;
  if (env.VERCEL !== "1" || env.VERCEL_ENV !== "production" || !PROD_HOSTS(env).includes((headers.get("host") ?? "").toLowerCase())) return undefined;
  return normalizeAddress(headers.get("x-vercel-forwarded-for") ?? "");
}
function secret(): string | undefined {
  const value = process.env.AUTH_THROTTLE_HMAC_SECRET;
  return value && value.length >= 32 && value.length <= 512 ? value : undefined;
}
function digest(label: "subject" | "source" | "pair", scope: ThrottleScope, email: string, address: TrustedAddress | undefined, key: string) {
  const value = label === "subject" ? `${scope}:${email}` : label === "source" ? `${scope}:${address}` : `${scope}:${email}:${address}`;
  return createHmac("sha256", key).update(`gatsby-auth-throttle:v1:${label}:${value}`).digest();
}
export function distributedThrottleEnabled() { return process.env.AUTH_THROTTLE_ENABLED === "true"; }
function reserveMemory(scope: ThrottleScope, email: string, address: TrustedAddress, key: string): ReserveResult {
  const now = Date.now(); const window = now - (now % 900_000); const pair = digest("pair", scope, email, address, key).toString("hex"); const source = digest("source", scope, email, address, key).toString("hex");
  const increment = (kind: string, value: string, limit: number) => { const id = `${kind}:${scope}:${value}`; const old = memoryBuckets.get(id); const next = !old || old.window !== window || old.expires < now ? { count: 1, window, expires: now + 86_400_000 } : { ...old, count: old.count + 1, expires: now + 86_400_000 }; memoryBuckets.set(id, next); return next.count <= limit; };
  const pairAllowed = increment("pair", pair, 10); const sourceAllowed = increment("source", source, 200);
  return pairAllowed && sourceAllowed ? { allowed: true } : { allowed: false, reason: "limited" };
}
// One client per instance, not per sign-in: under Fluid Compute a single
// instance serves many concurrent logins, and a fresh client per attempt is
// pure allocation churn on the hottest path in a class-period rush.
let throttleClient: SupabaseClient | null = null;
function rpc() { if (throttleClient) return throttleClient; const url = process.env.NEXT_PUBLIC_SUPABASE_URL; const key = process.env.SUPABASE_SERVICE_ROLE_KEY; if (!url || !key) throw new Error("throttle store unavailable"); throttleClient = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }); return throttleClient; }
function storeFailure(operation: "reserve" | "reset" | "support_clear") { emitOperationalEvent({ category: "auth", name: "throttle_store_error", outcome: "failed", operation }); }
export async function beginLoginThrottle(scope: ThrottleScope, email: string, headers: Headers): Promise<ReserveResult> {
  if (!distributedThrottleEnabled()) return { allowed: true };
  const key = secret(); const address = resolveTrustedClientAddress(headers);
  if (!key || !address || (process.env.NODE_ENV === "production" && process.env.DATA_BACKEND !== "supabase")) { storeFailure("reserve"); return { allowed: false, reason: "untrusted" }; }
  if (mockAllowed(process.env)) return reserveMemory(scope, email, address, key);
  try { const { data, error } = await rpc().rpc("begin_login_throttle_attempt", { p_scope: scope, p_pair_digest: digest("pair", scope, email, address, key), p_source_digest: digest("source", scope, email, address, key), p_subject_digest: digest("subject", scope, email, address, key), p_key_version: 1 }); if (error || !Array.isArray(data) || typeof data[0]?.allowed !== "boolean") throw new Error("invalid throttle RPC response"); return data[0].allowed ? { allowed: true } : { allowed: false, reason: "limited" }; } catch { storeFailure("reserve"); return { allowed: false, reason: "store" }; }
}
export async function resetLoginThrottlePair(scope: ThrottleScope, email: string, headers: Headers): Promise<void> {
  if (!distributedThrottleEnabled()) return;
  const key = secret(); const address = resolveTrustedClientAddress(headers);
  if (!key || !address || (process.env.NODE_ENV === "production" && process.env.DATA_BACKEND !== "supabase")) { storeFailure("reset"); return; }
  if (mockAllowed(process.env)) {
    memoryBuckets.delete(`pair:${scope}:${digest("pair", scope, email, address, key).toString("hex")}`);
    const src = memoryBuckets.get(`source:${scope}:${digest("source", scope, email, address, key).toString("hex")}`);
    const now = Date.now();
    // Successes are netted out of the source bucket (same window only, as in SQL), so it counts only failures in effect.
    if (src && src.count > 0 && src.window === now - (now % 900_000)) src.count -= 1;
    return;
  }
  try { const { error } = await rpc().rpc("record_login_throttle_success", { p_scope: scope, p_pair_digest: digest("pair", scope, email, address, key), p_source_digest: digest("source", scope, email, address, key), p_key_version: 1 }); if (error) throw error; } catch { storeFailure("reset"); }
}
export async function clearLoginThrottleForSupport(scope: ThrottleScope, email: string): Promise<boolean> {
  if (!distributedThrottleEnabled()) return true;
  const key = secret();
  if (!key || process.env.NODE_ENV === "production" && process.env.DATA_BACKEND !== "supabase" || mockAllowed(process.env)) { storeFailure("support_clear"); return false; }
  try { const { error } = await rpc().rpc("clear_login_throttle_subject", { p_scope: scope, p_subject_digest: digest("subject", scope, email, undefined, key), p_key_version: 1 }); if (error) throw error; emitOperationalEvent({ category: "auth", name: "throttle_support_clear", outcome: "success", operation: "support_clear" }); return true; } catch { storeFailure("support_clear"); return false; }
}
