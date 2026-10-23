import { createHash, randomBytes } from "node:crypto";

/** 256 bits of randomness, URL-safe. Shown to the student once; only its hash is stored. */
export function newCalendarToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashCalendarToken(token: string): Uint8Array {
  return new Uint8Array(createHash("sha256").update(token, "utf8").digest());
}
