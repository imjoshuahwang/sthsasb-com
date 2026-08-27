// Password hashing. Node's scrypt with a per-password random salt — no
// dependencies, and the plaintext is never stored or logged.

import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPassword(plain: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(plain, salt, 32).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(plain: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, expected] = parts;
  const actual = scryptSync(plain, salt, 32).toString("hex");
  const a = Buffer.from(actual, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** The shared code staff type to reach the dashboard. */
export function staffCode(): string {
  return process.env.STAFF_CODE ?? "3893";
}

export function checkStaffCode(entered: string): boolean {
  const a = Buffer.from(entered.trim());
  const b = Buffer.from(staffCode());
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Short, readable one-time password Pham can read aloud after approving a reset. */
export function makeTempPassword(): string {
  const words = ["saints", "orange", "royal", "fleur", "rally", "spirit"];
  const word = words[randomBytes(1)[0] % words.length];
  const num = 100 + (randomBytes(2).readUInt16BE(0) % 900);
  return `${word}${num}`;
}
