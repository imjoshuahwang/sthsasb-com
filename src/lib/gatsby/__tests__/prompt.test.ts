import { beforeEach, describe, expect, it, vi } from "vitest";

const promptState = vi.hoisted(() => ({ readFile: vi.fn() }));

vi.mock("node:fs/promises", () => ({ readFile: promptState.readFile }));

beforeEach(() => {
  vi.resetModules();
  promptState.readFile.mockReset();
});

describe("Gatsby system prompt", () => {
  it("fails safely to the minimal identity when glm.md exceeds its bound", async () => {
    promptState.readFile.mockResolvedValue("x".repeat(64_001));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { gatsbySystemPrompt } = await import("../prompt");

    const prompt = await gatsbySystemPrompt();

    expect(prompt).toContain("You assist only");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("exceeds 64000 characters"));
  });

  it("reads one valid identity once and reuses it for later chat turns", async () => {
    promptState.readFile.mockResolvedValue("Custom bounded identity");
    const { gatsbySystemPrompt } = await import("../prompt");

    await expect(gatsbySystemPrompt()).resolves.toBe("Custom bounded identity");
    await expect(gatsbySystemPrompt()).resolves.toBe("Custom bounded identity");
    expect(promptState.readFile).toHaveBeenCalledTimes(1);
  });
});
