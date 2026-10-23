import { describe, expect, it } from "vitest";
import { DEVICE_COOKIE, DEVICE_COOKIE_OPTIONS, resolveDeviceId } from "../device-cookie";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function fakeStore(initial?: string) {
  const jar = new Map<string, string>(initial ? [[DEVICE_COOKIE, initial]] : []);
  const sets: Array<{ name: string; value: string; options: unknown }> = [];
  return {
    sets,
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string, options: unknown) => { jar.set(name, value); sets.push({ name, value, options }); },
  };
}

describe("resolveDeviceId", () => {
  it("issues a random uuid cookie on first use", () => {
    const store = fakeStore();
    const id = resolveDeviceId(store);
    expect(id).toMatch(UUID);
    expect(store.sets).toEqual([{ name: DEVICE_COOKIE, value: id, options: DEVICE_COOKIE_OPTIONS }]);
  });

  it("reuses the existing id without setting again", () => {
    const id = resolveDeviceId(fakeStore());
    const store = fakeStore(id);
    expect(resolveDeviceId(store)).toBe(id);
    expect(store.sets).toHaveLength(0);
  });

  it("replaces a malformed cookie value", () => {
    const store = fakeStore("not-a-uuid");
    expect(resolveDeviceId(store)).toMatch(UUID);
    expect(store.sets).toHaveLength(1);
  });

  it("is httpOnly, Secure, SameSite=Lax, site-wide and long-lived", () => {
    expect(DEVICE_COOKIE_OPTIONS).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", path: "/" });
    expect(DEVICE_COOKIE_OPTIONS.maxAge).toBeGreaterThanOrEqual(60 * 60 * 24 * 365);
  });
});
