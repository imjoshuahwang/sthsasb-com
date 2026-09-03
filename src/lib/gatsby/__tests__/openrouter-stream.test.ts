import { describe, expect, it, vi } from "vitest";
import { createOpenRouterTextStream } from "../openrouter-stream";

const encoder = new TextEncoder();

function chunkBytes(text: string, cuts: number[]): Uint8Array[] {
  const bytes = encoder.encode(text);
  const chunks: Uint8Array[] = [];
  let start = 0;
  for (const end of cuts) {
    chunks.push(bytes.slice(start, end));
    start = end;
  }
  chunks.push(bytes.slice(start));
  return chunks;
}

async function readText(stream: ReadableStream<Uint8Array>): Promise<string> {
  return new Response(stream).text();
}

describe("OpenRouter SSE adapter", () => {
  it("preserves tokens across arbitrary SSE and multi-byte UTF-8 chunk boundaries", async () => {
    const sse = [
      ": OPENROUTER PROCESSING\r\n\r\n",
      'data: {"choices":[{"delta":{"content":"Hello 🌊"}}]}\r\n\r\n',
      'data: {"choices":[{"delta":{"content":" Mumbai"}}]}\n\n',
      "data: [DONE]\n\n",
    ].join("");
    const emojiByte = encoder.encode(sse.slice(0, sse.indexOf("🌊"))).byteLength;
    const chunks = chunkBytes(sse, [1, 7, 31, emojiByte + 1, emojiByte + 3, 97]);
    const upstream = new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks.shift();
        if (chunk) controller.enqueue(chunk);
        else controller.close();
      },
    });

    await expect(readText(createOpenRouterTextStream(upstream))).resolves.toBe("Hello 🌊 Mumbai");
  });

  it("does not drop a final data frame when the provider omits its trailing newline", async () => {
    const upstream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"final"}}]}'));
        controller.close();
      },
    });

    await expect(readText(createOpenRouterTextStream(upstream))).resolves.toBe("final");
  });

  it("cancels the provider body when the browser stops reading", async () => {
    const cancelled = vi.fn();
    const upstream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"first"}}]}\n\n'));
      },
      cancel: cancelled,
    });
    const reader = createOpenRouterTextStream(upstream).getReader();

    expect(new TextDecoder().decode((await reader.read()).value)).toBe("first");
    await reader.cancel("user stopped");

    expect(cancelled).toHaveBeenCalledWith("user stopped");
  });

  it("cancels the provider while a read is still pending", async () => {
    const cancelled = vi.fn();
    const upstream = new ReadableStream<Uint8Array>({ cancel: cancelled });
    const reader = createOpenRouterTextStream(upstream).getReader();
    const pendingRead = reader.read();

    await reader.cancel("navigate away");
    await expect(pendingRead).resolves.toEqual({ done: true, value: undefined });
    expect(cancelled).toHaveBeenCalledWith("navigate away");
  });
});
