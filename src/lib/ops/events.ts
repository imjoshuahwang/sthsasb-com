import "server-only";
import { createHmac, randomUUID } from "node:crypto";

export type OperationalErrorClass = "validation" | "auth_denied" | "throttled" | "forbidden" | "not_found" | "conflict" | "timeout" | "unavailable" | "db_constraint" | "db_connection" | "migration_mismatch" | "internal" | "unknown";
type DbOperation = "hours_adjust" | "student_profile_create";
type AdminOperation = "student_deactivate" | "student_restore" | "student_delete_permanent" | "student_rename" | "student_email_change" | "student_profile_update" | "password_reset" | "hours_adjust" | "attendance_set" | "signup_cancel" | "event_create" | "event_update" | "event_delete";
export type OperationalEvent =
  | { category: "auth"; name: "signin_failure" | "register_failure"; outcome: "denied" | "failed"; reason: "invalid_credentials" | "validation" | "invite" | "domain" | "duplicate" | "provider_failure" }
  | { category: "auth"; name: "throttle"; outcome: "throttled"; scope: "signin" | "register"; window_s: 900; limit: 10 }
  | { category: "auth"; name: "throttle_store_error"; outcome: "failed"; operation: "reserve" | "reset" | "support_clear" }
  | { category: "auth"; name: "throttle_support_clear"; outcome: "success"; operation: "support_clear" }
  | { category: "db"; name: "operation_failure"; outcome: "failed"; operation: DbOperation; error_class: OperationalErrorClass }
  | { category: "admin_mutation"; name: "outcome"; outcome: "success" | "failed"; operation: AdminOperation; error_class?: OperationalErrorClass };

type Correlation = { kind: "subject"; key_version: "v1"; digest: string };
const ERROR_CLASSES = new Set<OperationalErrorClass>(["validation", "auth_denied", "throttled", "forbidden", "not_found", "conflict", "timeout", "unavailable", "db_constraint", "db_connection", "migration_mismatch", "internal", "unknown"]);
const AUTH_REASONS = new Set(["invalid_credentials", "validation", "invite", "domain", "duplicate", "provider_failure"]);
const ADMIN_OPERATIONS = new Set<AdminOperation>(["student_deactivate", "student_restore", "student_delete_permanent", "student_rename", "student_email_change", "student_profile_update", "password_reset", "hours_adjust", "attendance_set", "signup_cancel", "event_create", "event_update", "event_delete"]);
const DB_OPERATIONS = new Set<DbOperation>(["hours_adjust", "student_profile_create"]);
const IDENTITY = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const KEY = /^[A-Za-z0-9_-]{32,128}$/;
const RELEASE_ID = /^[A-Za-z0-9._-]{1,64}$/;

function ownData(object: unknown): Record<string, unknown> | undefined {
  try {
    if (!object || typeof object !== "object" || Array.isArray(object) || Object.getPrototypeOf(object) !== Object.prototype) return undefined;
    const descriptors = Object.getOwnPropertyDescriptors(object);
    if (Object.values(descriptors).some((descriptor) => !("value" in descriptor) || !descriptor.enumerable)) return undefined;
    return Object.fromEntries(Object.entries(descriptors).map(([key, descriptor]) => [key, descriptor.value]));
  } catch { return undefined; }
}

function validEvent(input: unknown): OperationalEvent | undefined {
  const event = ownData(input);
  if (!event || typeof event.name !== "string" || typeof event.category !== "string" || typeof event.outcome !== "string") return undefined;
  const keys = Object.keys(event).sort().join(",");
  if ((event.name === "signin_failure" || event.name === "register_failure")
    && keys === "category,name,outcome,reason" && event.category === "auth" && (event.outcome === "denied" || event.outcome === "failed") && typeof event.reason === "string" && AUTH_REASONS.has(event.reason)) return event as OperationalEvent;
  if (event.name === "throttle" && keys === "category,limit,name,outcome,scope,window_s" && event.category === "auth" && event.outcome === "throttled" && (event.scope === "signin" || event.scope === "register") && event.window_s === 900 && event.limit === 10) return event as OperationalEvent;
  if (event.name === "throttle_store_error" && keys === "category,name,operation,outcome" && event.category === "auth" && event.outcome === "failed" && (event.operation === "reserve" || event.operation === "reset" || event.operation === "support_clear")) return event as OperationalEvent;
  if (event.name === "throttle_support_clear" && keys === "category,name,operation,outcome" && event.category === "auth" && event.outcome === "success" && event.operation === "support_clear") return event as OperationalEvent;
  if (event.name === "operation_failure" && keys === "category,error_class,name,operation,outcome" && event.category === "db" && event.outcome === "failed" && typeof event.operation === "string" && DB_OPERATIONS.has(event.operation as DbOperation) && typeof event.error_class === "string" && ERROR_CLASSES.has(event.error_class as OperationalErrorClass)) return event as OperationalEvent;
  if (event.name === "outcome" && (keys === "category,name,operation,outcome" || keys === "category,error_class,name,operation,outcome") && event.category === "admin_mutation" && (event.outcome === "success" || event.outcome === "failed") && typeof event.operation === "string" && ADMIN_OPERATIONS.has(event.operation as AdminOperation) && (event.error_class === undefined || (typeof event.error_class === "string" && ERROR_CLASSES.has(event.error_class as OperationalErrorClass)))) return event as OperationalEvent;
  return undefined;
}

function validatedCorrelation(normalizedEmail: string): Correlation | undefined {
  const key = process.env.OPS_CORRELATION_KEY;
  if (!key || !KEY.test(key) || !IDENTITY.test(normalizedEmail) || normalizedEmail.length > 254) return undefined;
  const digest = createHmac("sha256", key).update(`gatsby.ops.correlation.v1\0${normalizedEmail}`).digest().subarray(0, 16).toString("base64url");
  return /^[A-Za-z0-9_-]{22}$/.test(digest) ? { kind: "subject", key_version: "v1", digest } : undefined;
}

function emit(event: unknown, correlation?: Correlation): void {
  if (process.env.OPS_EVENTS_ENABLED !== "true") return;
  try {
    const safeEvent = validEvent(event);
    if (!safeEvent) return;
    const release = process.env.VERCEL_DEPLOYMENT_ID;
    const payload = { schema: "gatsby.ops.v1", ts: new Date().toISOString(), severity: safeEvent.outcome === "failed" ? "error" : "warn", ...safeEvent, request_id: randomUUID(), release_id: release && RELEASE_ID.test(release) ? release : "unknown", ...(correlation ? { correlation } : {}) };
    const line = JSON.stringify(payload);
    if (line.length > 1024) return;
    process.stdout.write(`${line}\n`);
  } catch { /* Optional telemetry must never affect an action. */ }
}

export function emitOperationalEvent(event: OperationalEvent): void { emit(event); }
/** Only this API can attach correlation, from an explicitly selected normalized email. */
export function emitOperationalEventForSubject(event: OperationalEvent, normalizedEmail: string): void { emit(event, validatedCorrelation(normalizedEmail)); }

export function normalizeOperationalError(error: unknown): OperationalErrorClass {
  try {
    if (typeof error === "object" && error !== null) {
      const candidate = error as { code?: unknown; status?: unknown };
      const code = typeof candidate.code === "string" && candidate.code.length <= 32 ? candidate.code.toLowerCase() : "";
      const status = typeof candidate.status === "number" ? candidate.status : 0;
      if (status === 401 || code.includes("auth")) return "auth_denied";
      if (status === 403) return "forbidden";
      if (status === 404) return "not_found";
      if (status === 409 || code === "23505") return "conflict";
      if (code.startsWith("23")) return "db_constraint";
      if (code.includes("connect") || code.startsWith("08")) return "db_connection";
      if (status === 408 || code.includes("timeout")) return "timeout";
      if (status === 503 || code.includes("unavailable")) return "unavailable";
    }
  } catch { /* Unknown is safely internal. */ }
  return "internal";
}
