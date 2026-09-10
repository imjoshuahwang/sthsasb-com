import { afterEach, describe, expect, it, vi } from "vitest";
import { publicActionError, DataRejection } from "@/lib/data/errors";
import { assertSafeOperationalEvent } from "../redaction";
import { emitOperationalEvent, emitOperationalEventForSubject, normalizeOperationalError } from "../events";

const valid = { category: "db", name: "operation_failure", outcome: "failed", operation: "hours_adjust", error_class: "internal" } as const;
afterEach(() => { delete process.env.OPS_EVENTS_ENABLED; delete process.env.OPS_CORRELATION_KEY; delete process.env.VERCEL_DEPLOYMENT_ID; vi.restoreAllMocks(); });

function capture() { process.env.OPS_EVENTS_ENABLED = "true"; return vi.spyOn(process.stdout, "write").mockImplementation(() => true); }

describe("operational event boundary", () => {
  it("emits one bounded allow-listed event and only internally generated correlation", () => {
    process.env.OPS_CORRELATION_KEY = "a".repeat(32);
    const write = capture();
    emitOperationalEventForSubject(valid, "student@students.esuhsd.org");
    const payload = JSON.parse(String(write.mock.calls[0]?.[0]));
    expect(payload).toMatchObject({ schema: "gatsby.ops.v1", ...valid, correlation: { kind: "subject", key_version: "v1" } });
    expect(payload.correlation.digest).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(JSON.stringify(payload)).not.toContain("student@students.esuhsd.org");
    expect(JSON.stringify(payload).length).toBeLessThanOrEqual(1024);
  });

  it("drops token, email, oversized, control, unicode, and invalid enum values in every event string slot", () => {
    const write = capture();
    const hostile = ["Bearer AUDIT_TOKEN", "student@audit.invalid", "x".repeat(2000), "line\nbreak", "𝒖𝒏𝒊𝒄𝒐𝒅𝒆"];
    for (const value of hostile) {
      for (const event of [
        { ...valid, name: value }, { ...valid, category: value }, { ...valid, outcome: value }, { ...valid, operation: value }, { ...valid, error_class: value },
        { category: "auth", name: "register_failure", outcome: "failed", reason: value },
        { category: "auth", name: "throttle", outcome: "throttled", scope: value, window_s: 900, limit: 10 },
      ]) emitOperationalEvent(event as never);
      emitOperationalEventForSubject(valid, value);
    }
    for (const call of write.mock.calls) for (const value of hostile) expect(String(call[0])).not.toContain(value);
  });

  it("drops fake correlation-shaped data, bad keys and malformed identity without throwing", () => {
    const write = capture();
    for (const key of [undefined, " ", "short", "a".repeat(31), "!".repeat(32)]) {
      if (key === undefined) delete process.env.OPS_CORRELATION_KEY; else process.env.OPS_CORRELATION_KEY = key;
      expect(() => emitOperationalEventForSubject(valid, "student@audit.invalid")).not.toThrow();
    }
    process.env.OPS_CORRELATION_KEY = "a".repeat(32);
    emitOperationalEvent({ ...valid, correlation: { kind: "subject", key_version: "v1", digest: "student@audit.invalid" } } as never);
    expect(write.mock.calls).toHaveLength(5);
    for (const call of write.mock.calls) expect(String(call[0])).not.toContain("student@audit.invalid");
  });

  it("drops circular, getter, toJSON, proxy, inherited, and write-failure inputs without affecting callers", () => {
    const write = capture();
    const circular: Record<string, unknown> = { ...valid }; circular.extra = circular;
    const getter = Object.defineProperty({}, "name", { enumerable: true, get() { throw new Error("secret"); } });
    const withJson = { ...valid, toJSON() { throw new Error("secret"); } };
    const inherited = Object.create(valid) as object;
    const proxy = new Proxy({ ...valid }, { get() { throw new Error("secret"); } });
    for (const event of [circular, getter, withJson, inherited, proxy]) expect(() => emitOperationalEvent(event as never)).not.toThrow();
    write.mockImplementation(() => { throw new Error("write failed"); });
    expect(() => emitOperationalEvent(valid)).not.toThrow();
    for (const call of write.mock.calls) expect(String(call[0])).not.toContain("secret");
  });

  it("rejects nested objects, getters, arrays, and non-plain prototypes in the legacy assertion", () => {
    for (const hostile of [{ email: "student@audit.invalid" }, { body: ["Bearer token"] }, Object.defineProperty({}, "x", { get() { return "secret"; } }), Object.create({ token: "secret" })]) expect(() => assertSafeOperationalEvent(hostile)).toThrow();
  });

  it("normalizes unknown backend errors and retains approved DataRejection responses", () => {
    expect(normalizeOperationalError(new Error("SQL select secret"))).toBe("internal");
    expect(normalizeOperationalError(new Proxy({}, { get() { throw new Error("secret"); } }))).toBe("internal");
    expect(publicActionError(new Error("database url https://secret"), "Try again later.")).toBe("Try again later.");
    expect(publicActionError(new DataRejection(409, "This shift is closed."), "Try again later.")).toBe("This shift is closed.");
  });
});
