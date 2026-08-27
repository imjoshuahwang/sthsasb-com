import "server-only";

import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);
const STORE_PATH = path.join(process.cwd(), ".data", "staff-auth.json");

type Credential = { hash: string; salt: string; createdAt: string };
type Attempt = { count: number; lockedUntil: string | null; alerted: boolean };
type StaffAuthStore = { credentials: Record<string, Credential>; attempts: Record<string, Attempt> };

const EMPTY_STORE: StaffAuthStore = { credentials: {}, attempts: {} };
let mutationQueue = Promise.resolve();

function normalized(email: string) {
  return email.trim().toLowerCase();
}

async function load(): Promise<StaffAuthStore> {
  try {
    const parsed: unknown = JSON.parse(await readFile(STORE_PATH, "utf8"));
    if (!parsed || typeof parsed !== "object") return structuredClone(EMPTY_STORE);
    const value = parsed as Partial<StaffAuthStore>;
    return {
      credentials: value.credentials && typeof value.credentials === "object" ? value.credentials : {},
      attempts: value.attempts && typeof value.attempts === "object" ? value.attempts : {},
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return structuredClone(EMPTY_STORE);
    throw error;
  }
}

async function save(store: StaffAuthStore) {
  await mkdir(path.dirname(STORE_PATH), { recursive: true });
  const temporary = `${STORE_PATH}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  await writeFile(temporary, `${JSON.stringify(store, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await rename(temporary, STORE_PATH);
}

async function mutate<T>(work: (store: StaffAuthStore) => Promise<T>): Promise<T> {
  const previous = mutationQueue;
  let release!: () => void;
  mutationQueue = new Promise<void>((resolve) => { release = resolve; });
  // A failed disk write must not strand every later sign-in behind its rejected
  // promise. The next mutation gets a fresh read and can recover normally.
  await previous.catch(() => undefined);
  try {
    const store = await load();
    const result = await work(store);
    await save(store);
    return result;
  } finally {
    release();
  }
}

async function hashPassword(password: string, salt: Buffer) {
  return Buffer.from(await scrypt(password, salt, 64) as ArrayBuffer);
}

function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (/^\d+$/.test(password)) return "Use more than numbers in your password.";
  return null;
}

function lockDurationMs(count: number) {
  if (count === 10) return 60_000;
  if (count === 11) return 3 * 60_000;
  return 5 * 60_000;
}

export async function staffPasswordStatus(email: string) {
  const store = await load();
  const attempt = store.attempts[normalized(email)];
  return {
    hasPassword: Boolean(store.credentials[normalized(email)]),
    lockedUntil: attempt?.lockedUntil ?? null,
  };
}

export async function setStaffPassword(email: string, password: string): Promise<{ error?: string }> {
  const problem = passwordProblem(password);
  if (problem) return { error: problem };

  return mutate(async (store) => {
    const account = normalized(email);
    if (store.credentials[account]) return { error: "This account already has a password. Sign in with it instead." };

    for (const credential of Object.values(store.credentials)) {
      const candidate = await hashPassword(password, Buffer.from(credential.salt, "base64"));
      if (timingSafeEqual(candidate, Buffer.from(credential.hash, "base64"))) {
        return { error: "That password is already taken — pick another." };
      }
    }

    const salt = randomBytes(16);
    const hash = await hashPassword(password, salt);
    store.credentials[account] = {
      salt: salt.toString("base64"), hash: hash.toString("base64"), createdAt: new Date().toISOString(),
    };
    delete store.attempts[account];
    return {};
  });
}

export async function verifyStaffPassword(email: string, password: string): Promise<{
  ok: boolean;
  lockedUntil: string | null;
  alert: boolean;
}> {
  return mutate(async (store) => {
    const account = normalized(email);
    const attempt = store.attempts[account] ?? { count: 0, lockedUntil: null, alerted: false };
    const now = Date.now();
    if (attempt.lockedUntil && new Date(attempt.lockedUntil).getTime() > now) {
      return { ok: false, lockedUntil: attempt.lockedUntil, alert: false };
    }
    attempt.lockedUntil = null;

    const credential = store.credentials[account];
    const actual = credential
      ? await hashPassword(password, Buffer.from(credential.salt, "base64"))
      : null;
    const matches = actual && timingSafeEqual(actual, Buffer.from(credential.hash, "base64"));
    if (matches) {
      delete store.attempts[account];
      return { ok: true, lockedUntil: null, alert: false };
    }

    attempt.count += 1;
    let alert = false;
    if (attempt.count >= 10) attempt.lockedUntil = new Date(now + lockDurationMs(attempt.count)).toISOString();
    if (attempt.count >= 20 && !attempt.alerted) {
      attempt.alerted = true;
      alert = true;
    }
    store.attempts[account] = attempt;
    return { ok: false, lockedUntil: attempt.lockedUntil, alert };
  });
}
