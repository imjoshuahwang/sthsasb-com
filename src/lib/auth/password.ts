// scrypt password hashing. Stored form: "scrypt$N$r$p$<salt-hex>$<hash-hex>"
// so the parameters travel with the hash — a future cost bump doesn't break
// verifying passwords hashed under the old cost.

import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "crypto";

function scryptAsync(password: string, salt: Buffer, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

const N = 16384;
const r = 8;
const p = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await scryptAsync(password, salt, KEY_LENGTH, { N, r, p, maxmem: 128 * N * r * 2 });
  return `scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, nStr, rStr, pStr, saltHex, hashHex] = parts;
  const costN = Number(nStr);
  const costR = Number(rStr);
  const costP = Number(pStr);
  if (!Number.isFinite(costN) || !Number.isFinite(costR) || !Number.isFinite(costP)) return false;

  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scryptAsync(password, salt, expected.length, {
    N: costN, r: costR, p: costP, maxmem: 128 * costN * costR * 2,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** A fixed, never-matching hash — used so a sign-in against a missing
 * account still runs a full scrypt compute, and the response time doesn't
 * leak whether the email exists. */
export const DUMMY_HASH = `scrypt$16384$8$1$${"a".repeat(32)}$${"b".repeat(128)}`;
