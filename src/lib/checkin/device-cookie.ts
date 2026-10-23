import "server-only";

// One phone, one check-in (#186). A random id in an httpOnly cookie, nothing
// personal and no fingerprinting. Issued on the first student check-in.

import { cookies } from "next/headers";

export const DEVICE_COOKIE = "gz_device";

export const DEVICE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
  maxAge: 60 * 60 * 24 * 400, // browsers cap cookie lifetime at about 400 days
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type DeviceStore = {
  get(name: string): { value: string } | undefined;
  set(name: string, value: string, options: typeof DEVICE_COOKIE_OPTIONS): unknown;
};

/** Existing id if the cookie holds a valid one, else a fresh id that is set on the store. */
export function resolveDeviceId(store: DeviceStore): string {
  const existing = store.get(DEVICE_COOKIE)?.value;
  if (existing && UUID.test(existing)) return existing;
  const id = crypto.randomUUID();
  store.set(DEVICE_COOKIE, id, DEVICE_COOKIE_OPTIONS);
  return id;
}

/** For Server Actions and Route Handlers, where cookies can be set. */
export async function getOrIssueDeviceId(): Promise<string> {
  return resolveDeviceId(await cookies());
}
