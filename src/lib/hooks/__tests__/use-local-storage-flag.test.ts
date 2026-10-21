import { afterEach, describe, expect, it, vi } from "vitest";
import { readFlag, writeFlag } from "../use-local-storage-flag";

function stubStorage(impl: Partial<Storage>) {
  vi.stubGlobal("window", { localStorage: impl });
}

afterEach(() => vi.unstubAllGlobals());

describe("local storage flag", () => {
  it("reads '1' as true and anything else as false", () => {
    stubStorage({ getItem: () => "1" });
    expect(readFlag("k")).toBe(true);
    stubStorage({ getItem: () => "0" });
    expect(readFlag("k")).toBe(false);
    stubStorage({ getItem: () => null });
    expect(readFlag("k")).toBe(false);
  });

  it("falls back to false when storage throws (Safari private mode)", () => {
    stubStorage({
      getItem: () => {
        throw new Error("denied");
      },
    });
    expect(readFlag("k")).toBe(false);
  });

  it("writes 1/0 and swallows storage errors", () => {
    const setItem = vi.fn();
    stubStorage({ setItem });
    writeFlag("k", true);
    expect(setItem).toHaveBeenCalledWith("k", "1");
    stubStorage({
      setItem: () => {
        throw new Error("full");
      },
    });
    expect(() => writeFlag("k", false)).not.toThrow();
  });
});
