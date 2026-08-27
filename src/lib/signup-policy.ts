// A student signing up at 3:35 for a 3:40 shift isn't a real plan, and it's
// exactly the kind of signup that breaks a roster that's already been
// printed. Signups close a fixed window before the shift starts, regardless
// of whether an admin remembered to flip the opportunity to "closed" —
// closing it automatically is the whole point.

export const SIGNUP_CLOSE_HOURS_BEFORE = 1;

export function signupsCloseAt(startsAtIso: string): number {
  return new Date(startsAtIso).getTime() - SIGNUP_CLOSE_HOURS_BEFORE * 60 * 60 * 1000;
}

export function isSignupWindowClosed(startsAtIso: string, nowMs: number): boolean {
  return nowMs >= signupsCloseAt(startsAtIso);
}
