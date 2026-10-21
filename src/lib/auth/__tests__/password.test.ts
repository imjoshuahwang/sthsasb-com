import { describe, expect, it } from "vitest";
import { hashPassword, safeEqual, verifyPassword } from "../password";

describe("password hash verification", () => {
  it("accepts only the password used to create a valid hash", async () => {
    const stored = await hashPassword("correct horse battery staple");

    await expect(verifyPassword("correct horse battery staple", stored)).resolves.toBe(true);
    await expect(verifyPassword("wrong", stored)).resolves.toBe(false);
  });

  it("fails closed for an empty hash instead of matching every password", async () => {
    await expect(verifyPassword("anything", "scrypt$16384$8$1$$")).resolves.toBe(false);
  });

  it("rejects abusive parameters without invoking scrypt", async () => {
    const salt = "a".repeat(32);
    const hash = "b".repeat(128);

    await expect(verifyPassword("anything", `scrypt$1073741824$8$1$${salt}$${hash}`)).resolves.toBe(false);
  });
});

describe("safeEqual", () => {
  it("compares secrets of any length in constant-time form", () => {
    expect(safeEqual("13579", "13579")).toBe(true);
    expect(safeEqual("13579", "1357")).toBe(false);
    expect(safeEqual("", "x")).toBe(false);
  });
});
