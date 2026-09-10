/** Legacy defensive assertion for tests and future callers; event construction is allow-list based. */
export function assertSafeOperationalEvent(value: unknown): asserts value is Record<string, unknown> {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) throw new TypeError("Unsafe operational event");
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(value))) {
      if (/email|token|cookie|authorization|password|body|query|url|error|stack|message/i.test(key) || !("value" in descriptor) || !descriptor.enumerable || (typeof descriptor.value === "object" && descriptor.value !== null) || typeof descriptor.value === "function") throw new TypeError("Unsafe operational event");
    }
  } catch { throw new TypeError("Unsafe operational event"); }
}
