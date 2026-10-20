import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const actionState = vi.hoisted(() => ({
  getSession: vi.fn(),
  setStudentProfile: vi.fn(),
  getAccount: vi.fn(),
  setCookie: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ set: actionState.setCookie })),
}));

vi.mock("next/navigation", () => ({ redirect: actionState.redirect }));
vi.mock("@/lib/auth", () => ({ getSession: actionState.getSession }));
vi.mock("@/lib/data", () => ({
  db: {
    setStudentProfile: actionState.setStudentProfile,
    getAccount: actionState.getAccount,
  },
}));

import { verifySessionCookie } from "@/lib/auth/session";
import { completeStudentProfile } from "../actions";

const TEST_SECRET = "test-secret-that-is-longer-than-thirty-two-characters";

beforeEach(() => {
  vi.stubEnv("AUTH_SECRET", TEST_SECRET);
  actionState.getSession.mockReset().mockResolvedValue({
    email: "student@students.esuhsd.org",
    name: "Student",
    role: "student",
    isAdmin: false,
    isStaff: false,
    profileComplete: false,
    sessionGeneration: 9,
  });
  actionState.setStudentProfile.mockReset().mockResolvedValue(undefined);
  actionState.getAccount.mockReset();
  actionState.setCookie.mockReset();
  actionState.redirect.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("completeStudentProfile", () => {
  it("re-mints the generation already verified without a second account read", async () => {
    const form = new FormData();
    form.set("studentId", "12345678");
    form.set("gradeLevel", "12");
    form.set("asbPeriod", "  2 ");
    form.set("officerScope", "none");
    form.set("officerRole", "");

    await expect(completeStudentProfile(undefined, form)).rejects.toThrow("NEXT_REDIRECT:/me");

    expect(actionState.getAccount).not.toHaveBeenCalled();
    expect(actionState.setCookie).toHaveBeenCalledTimes(1);
    const [, cookie] = actionState.setCookie.mock.calls[0];
    expect(verifySessionCookie(cookie)).toMatchObject({
      email: "student@students.esuhsd.org",
      profileComplete: true,
      sessionGeneration: 9,
    });
  });
});
