import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  getSession: vi.fn(),
  issueCalendarToken: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: state.revalidatePath }));
vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ host: "sthsasb.test", "x-forwarded-proto": "https" })),
}));
vi.mock("@/lib/auth", () => ({ getSession: state.getSession }));
vi.mock("@/lib/data", () => ({ db: { issueCalendarToken: state.issueCalendarToken } }));

import { hashCalendarToken } from "@/lib/calendar-feed/token";
import { issueCalendarFeedAction } from "../actions";

const session = (email: string) => ({ email, name: "S", role: "student", isAdmin: false, isStaff: false });

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
  state.getSession.mockReset().mockResolvedValue(session("a@students.esuhsd.org"));
  state.issueCalendarToken.mockReset().mockResolvedValue({ createdAt: new Date().toISOString() });
  state.revalidatePath.mockReset();
});

describe("issueCalendarFeedAction", () => {
  it("issues for the session's own roster row and returns a URL whose token matches the stored hash", async () => {
    const result = await issueCalendarFeedAction();
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(state.issueCalendarToken).toHaveBeenCalledTimes(1);
    const arg = state.issueCalendarToken.mock.calls[0][0];
    expect(arg.email).toBe("a@students.esuhsd.org");
    expect(arg.actor).toBe("a@students.esuhsd.org");

    const m = result.url.match(/^https:\/\/sthsasb\.test\/api\/calendar\/([A-Za-z0-9_-]+)\.ics$/);
    expect(m).not.toBeNull();
    expect(Buffer.from(hashCalendarToken(m![1])).equals(Buffer.from(arg.tokenHash))).toBe(true);
    // The raw token is never handed to the data layer.
    expect(JSON.stringify(arg)).not.toContain(m![1]);
  });

  it("cannot be pointed at another student: the action accepts no email", async () => {
    expect(issueCalendarFeedAction.length).toBe(0);
    state.getSession.mockResolvedValue(session("b@students.esuhsd.org"));
    await issueCalendarFeedAction();
    expect(state.issueCalendarToken.mock.calls[0][0].email).toBe("b@students.esuhsd.org");
  });

  it("makes a fresh token each time (regenerate)", async () => {
    const a = await issueCalendarFeedAction();
    const b = await issueCalendarFeedAction();
    expect(a.ok && b.ok && a.url !== b.url).toBe(true);
    expect(state.issueCalendarToken).toHaveBeenCalledTimes(2);
  });

  it("refuses a signed-out caller without touching the data layer", async () => {
    state.getSession.mockResolvedValue(null);
    expect(await issueCalendarFeedAction()).toEqual({ ok: false, error: "You're not signed in." });
    expect(state.issueCalendarToken).not.toHaveBeenCalled();
  });

  it("reports a failure instead of a URL when the data layer throws", async () => {
    state.issueCalendarToken.mockRejectedValue(new Error("db down"));
    const result = await issueCalendarFeedAction();
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("api/calendar");
  });

  it("prefers the configured public origin", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://sthsasb.com/");
    const result = await issueCalendarFeedAction();
    expect(result.ok && result.url.startsWith("https://sthsasb.com/api/calendar/")).toBe(true);
  });
});
