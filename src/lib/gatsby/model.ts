// Which OpenRouter model the Gatsby chat talks to.
//
// Deliberately NOT a hardcoded constant. Model slugs on OpenRouter churn —
// z-ai shipped glm-4.5 → 4.6 → 4.7 → 5 → 5.1 → 5.2 → 5.3 inside a year — and a
// pinned string means the chat silently 404s the day a slug is retired. So:
//
//   1. OPENROUTER_MODEL wins outright. One env var is the whole escape hatch:
//      pinning a version, or slotting in a free model (e.g. z-ai/glm-5.2:free)
//      when budget matters more than quality, needs no code change.
//   2. Otherwise resolve the newest `z-ai/glm-*-flash` from OpenRouter's
//      public /api/v1/models list. "flash" is the cheap tier — as of
//      2026-08-30, z-ai/glm-5.3-flash is $0.075/M in, $0.25/M out, roughly
//      20x cheaper than the full glm-5.3 for a school's ASB assistant.
//   3. If that fetch fails (offline, rate limit, shape change), fall back to
//      the literal slug verified live on 2026-08-30.
//
// The /models endpoint needs no API key, so this resolves even before Josh has
// added OPENROUTER_API_KEY — a missing key is a separate, clearly-reported
// failure (see api/gatsby/chat/route.ts), not a mysterious model error.

/** Verified live against OpenRouter on 2026-08-30. Last-resort only. */
export const FALLBACK_MODEL = "z-ai/glm-5.3-flash";

const MODELS_URL = "https://openrouter.ai/api/v1/models";

interface OpenRouterModel {
  id?: unknown;
}

/**
 * Sorts `z-ai/glm-<version>-flash` ids newest-first by comparing the numeric
 * version segments (5.3 > 5 > 4.7), because a plain string sort puts
 * "glm-4.7-flash" after "glm-5.3-flash" and would pick the older model.
 */
function versionKey(id: string): number[] {
  const match = /^z-ai\/glm-([\d.]+)-flash$/.exec(id);
  if (!match) return [];
  return match[1].split(".").map((part) => Number(part) || 0);
}

function isNewer(a: number[], b: number[]): boolean {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left > right;
  }
  return false;
}

/** Exported for testing the ordering rule without a network call. */
export function pickNewestFlash(ids: string[]): string | null {
  let best: string | null = null;
  let bestKey: number[] = [];
  for (const id of ids) {
    // Suffixed variants (`:free`, `:batch`, `:nitro`) are different products
    // with different pricing and availability — only an exact base slug is a
    // safe automatic pick. Someone who wants `:free` sets OPENROUTER_MODEL.
    if (id.includes(":")) continue;
    const key = versionKey(id);
    if (key.length === 0) continue;
    if (best === null || isNewer(key, bestKey)) {
      best = id;
      bestKey = key;
    }
  }
  return best;
}

// Module-level cached promise: resolved once per server process, shared by
// every concurrent request. A plain `let cached: string` would let a burst of
// simultaneous first requests each fire their own /models fetch.
let resolution: Promise<string> | null = null;

async function resolveFromOpenRouter(): Promise<string> {
  try {
    const res = await fetch(MODELS_URL, {
      headers: { accept: "application/json" },
      // Next caches fetches by default in this version; a model list that
      // never refreshes for the life of a deploy defeats the point.
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`models list returned ${res.status}`);
    const body = (await res.json()) as { data?: OpenRouterModel[] };
    const ids = (body.data ?? [])
      .map((m) => m.id)
      .filter((id): id is string => typeof id === "string");
    const picked = pickNewestFlash(ids);
    if (!picked) throw new Error("no z-ai/glm-*-flash id in the models list");
    return picked;
  } catch (error) {
    // Not fatal: the fallback is a slug that was live when this was written.
    // Logged rather than swallowed so a persistent outage is visible in the
    // server log instead of showing up as "the model feels old".
    console.warn(
      `gatsby/model: falling back to ${FALLBACK_MODEL} — ${(error as Error).message}`,
    );
    return FALLBACK_MODEL;
  }
}

export function gatsbyModel(): Promise<string> {
  const pinned = process.env.OPENROUTER_MODEL?.trim();
  if (pinned) return Promise.resolve(pinned);
  resolution ??= resolveFromOpenRouter();
  return resolution;
}
