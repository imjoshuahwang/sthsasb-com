// In-memory sliding-window limiter. Per server process, like the sign-in
// lockout in app/login/auth-helpers.ts: it resets on cold start and is not
// shared across instances, which is enough to blunt token guessing.

export function createSlidingWindowLimiter({ limit, windowMs, now = Date.now }: { limit: number; windowMs: number; now?: () => number }) {
  const hits = new Map<string, number[]>();
  return {
    /** Records a hit and returns false when the key is over the limit. */
    hit(key: string): boolean {
      const t = now();
      const recent = (hits.get(key) ?? []).filter((x) => x > t - windowMs);
      if (recent.length >= limit) {
        hits.set(key, recent);
        return false;
      }
      recent.push(t);
      hits.set(key, recent);
      if (hits.size > 10_000) for (const [k, v] of hits) if (v[v.length - 1] <= t - windowMs) hits.delete(k);
      return true;
    },
    reset() {
      hits.clear();
    },
  };
}
