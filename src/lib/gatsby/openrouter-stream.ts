const MAX_SSE_LINE_CHARS = 256 * 1024;
const INTERRUPTED_MESSAGE = "\n\n[stream interrupted]";

function tokenFromLine(line: string): string | null | "done" {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return null;

  const payload = trimmed.slice(5).trim();
  if (payload === "[DONE]") return "done";

  try {
    const parsed = JSON.parse(payload) as {
      choices?: { delta?: { content?: unknown } }[];
    };
    const token = parsed.choices?.[0]?.delta?.content;
    return typeof token === "string" && token ? token : null;
  } catch {
    // A malformed provider frame should not discard the valid reply around it.
    return null;
  }
}

/**
 * Converts OpenRouter's SSE response into the plain UTF-8 stream consumed by
 * Gatsby's browser client. Pulling stays demand-driven and cancellation is
 * explicitly forwarded to the provider response body.
 */
export function createOpenRouterTextStream(
  upstream: ReadableStream<Uint8Array>,
): ReadableStream<Uint8Array> {
  const reader = upstream.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";
  let cancelled = false;
  let released = false;

  function release() {
    if (released) return;
    released = true;
    reader.releaseLock();
  }

  async function cancelUpstream(reason?: unknown) {
    if (released) return;
    try {
      await reader.cancel(reason);
    } catch {
      // The provider body may already have errored or been aborted.
    } finally {
      release();
    }
  }

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        for (;;) {
          const newline = buffer.indexOf("\n");
          if (newline !== -1) {
            const line = buffer.slice(0, newline);
            buffer = buffer.slice(newline + 1);
            const token = tokenFromLine(line);
            if (token === "done") {
              await cancelUpstream("OpenRouter sent [DONE]");
              controller.close();
              return;
            }
            if (token) {
              controller.enqueue(encoder.encode(token));
              return;
            }
            continue;
          }

          const { done, value } = await reader.read();
          if (cancelled) return;
          if (done) {
            buffer += decoder.decode();
            const token = tokenFromLine(buffer);
            release();
            if (token && token !== "done") controller.enqueue(encoder.encode(token));
            controller.close();
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          if (buffer.length > MAX_SSE_LINE_CHARS) {
            throw new Error("OpenRouter sent an overlong SSE line");
          }
        }
      } catch (error) {
        if (cancelled) return;
        await cancelUpstream(error);
        if ((error as Error).name !== "AbortError") {
          console.error("gatsby/chat: stream failed", error);
          controller.enqueue(encoder.encode(INTERRUPTED_MESSAGE));
        }
        controller.close();
      }
    },

    async cancel(reason) {
      cancelled = true;
      await cancelUpstream(reason);
    },
  });
}
