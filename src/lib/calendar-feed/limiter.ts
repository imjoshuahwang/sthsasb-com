import { createHash } from "node:crypto";
import { resolveTrustedClientAddress } from "@/lib/auth/throttle";
import { createSlidingWindowLimiter } from "@/lib/rate-limit";

/** 30 feed requests a minute per address: calendar apps poll hourly, so only guessing hits this. */
export const feedLimiter = createSlidingWindowLimiter({ limit: 30, windowMs: 60_000 });

/**
 * Bucket key for a feed request: the trusted client address, or, when none can
 * be trusted, the token's hash. That keeps one shared bucket from letting a
 * single prober lock every subscriber out.
 */
export function feedLimitKey(headers: Headers, token: string, env: NodeJS.ProcessEnv = process.env): string {
  const address = resolveTrustedClientAddress(headers, env);
  return address ? `ip:${address}` : `token:${createHash("sha256").update(token, "utf8").digest("hex")}`;
}
