import { describe, expect, it, vi } from "vitest";
import { readBoundedJson, RequestBodyTooLargeError } from "../request-body";

describe("bounded JSON request reader", () => {
  it("rejects a declared oversized body before reading it", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({ cancel });
    const req = new Request("https://sthsasb.com/api/gatsby/chat", {
      method: "POST",
      headers: { "content-length": "101" },
      body,
      duplex: "half",
    } as RequestInit);

    await expect(readBoundedJson(req, 100)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    expect(cancel).not.toHaveBeenCalled();
  });

  it("counts streamed bytes when Content-Length is absent", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"message":"'));
        controller.enqueue(new TextEncoder().encode("too large"));
      },
      cancel,
    });
    const req = new Request("https://sthsasb.com/api/gatsby/chat", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);

    await expect(readBoundedJson(req, 12)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    expect(cancel).toHaveBeenCalledWith("request body too large");
  });

  it("decodes valid multi-byte JSON split inside a character", async () => {
    const bytes = new TextEncoder().encode('{"message":"🌊"}');
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 14));
        controller.enqueue(bytes.slice(14));
        controller.close();
      },
    });
    const req = new Request("https://sthsasb.com/api/gatsby/chat", {
      method: "POST",
      body,
      duplex: "half",
    } as RequestInit);

    await expect(readBoundedJson(req, 100)).resolves.toEqual({ message: "🌊" });
  });
});
