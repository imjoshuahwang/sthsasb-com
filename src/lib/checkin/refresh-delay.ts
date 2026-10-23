// Client-safe schedule for the staff QR display (#185). The display never reads
// its own clock: the server says how many ms are left in the current window.

/** Never poll faster than this, even when rotation is imminent. */
export const MIN_REFRESH_MS = 5_000;
const MAX_BACKOFF_MS = 60_000;

export function refreshDelayMs({ refreshInMs, failures }: { refreshInMs: number; failures: number }): number {
  if (failures > 0) return Math.min(MAX_BACKOFF_MS, MIN_REFRESH_MS * 2 ** (failures - 1));
  return Math.max(MIN_REFRESH_MS, refreshInMs);
}
