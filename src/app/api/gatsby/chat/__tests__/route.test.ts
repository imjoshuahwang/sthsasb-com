import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  gatsbyModel: vi.fn(),
  gatsbySystemPrompt: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getSession: mocks.getSession }));
vi.mock("@/lib/gatsby/model", () => ({ gatsbyModel: mocks.gatsbyModel }));
vi.mock("@/lib/gatsby/prompt", () => ({ gatsbySystemPrompt: mocks.gatsbySystemPrompt }));

import { POST } from "../route";

describe("POST /api/gatsby/chat", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv("OPENROUTER_API_KEY", "test-key");
    mocks.getSession.mockResolvedValue({
      email: `staff-${crypto.randomUUID()}@esuhsd.org`,
      isStaff: true,
    });
    mocks.gatsbyModel.mockResolvedValue("test/model");
    mocks.gatsbySystemPrompt.mockResolvedValue("system prompt");
  });

  it("rejects an oversized streamed request before model or provider work", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const req = new Request("https://sthsasb.com/api/gatsby/chat", {
      method: "POST",
      body: JSON.stringify({ messages: [{ role: "user", content: "x".repeat(140_000) }] }),
      headers: { "content-type": "application/json" },
    });

    const response = await POST(req as never);

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: "Chat request is too large." });
    expect(mocks.gatsbyModel).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends explicit output bounds and streams a terminal frame without a newline", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(
      'data: {"choices":[{"delta":{"content":"bounded"}}]}',
      { status: 200 },
    ));
    vi.stubGlobal("fetch", fetchMock);
    const req = new Request("https://sthsasb.com/api/gatsby/chat", {
      method: "POST",
      body: JSON.stringify({ messages: [{ role: "user", content: "hello" }] }),
      headers: { "content-type": "application/json" },
    });

    const response = await POST(req as never);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const providerBody = JSON.parse(String(init.body));

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("bounded");
    expect(providerBody.max_tokens).toBe(1200);
    expect(providerBody.messages).toEqual([
      { role: "system", content: "system prompt" },
      { role: "user", content: "hello" },
    ]);
  });
});
