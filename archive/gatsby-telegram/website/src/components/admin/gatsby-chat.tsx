"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GatsbyMark } from "@/components/shell/brand";
import { cn } from "@/lib/utils";

/**
 * The native Gatsby chat.
 *
 * Replaces an embedded Open WebUI iframe. **Honest note:** Open WebUI is a
 * SvelteKit app — its components cannot be dropped into this React codebase.
 * What follows matches its layout and interaction pattern (centered column,
 * user turns right-aligned and plain, assistant turns left-aligned prose,
 * tokens appearing as they stream, an autogrowing composer pinned at the
 * bottom). It is not a fork of its files, and nothing here shares code with it.
 *
 * Talks to /api/gatsby/chat, which re-streams OpenRouter's SSE as plain UTF-8
 * text — so this side needs no SSE parser, just a reader loop appending to the
 * last message.
 */

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

const SUGGESTIONS = [
  "Draft the agenda for Wednesday's ASB paperwork meeting.",
  "Two freshman clubs look like duplicates. How should I handle it?",
  "Write a 3-sentence announcement for the Homecoming rally.",
  "What has to be true before I can award volunteer hours?",
];

export function GatsbyChat({ configured }: { configured: boolean }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Follow the tail of the reply as it streams. `scrollTop = scrollHeight`
  // rather than scrollIntoView: the latter scrolls the whole page (and the
  // admin shell around it) rather than just this panel.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Autogrow the composer up to a ceiling, then let it scroll — a fixed
  // single-line input makes anyone drafting an announcement type blind.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft]);

  // A stream left running after the component unmounts keeps burning tokens
  // against the school's key for a page nobody is looking at.
  useEffect(() => () => abortRef.current?.abort(), []);

  const send = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      const history: ChatMessage[] = [...messages, { role: "user", content: trimmed }];
      setMessages([...history, { role: "assistant", content: "" }]);
      setDraft("");
      setError(null);
      setStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await fetch("/api/gatsby/chat", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ messages: history }),
          signal: controller.signal,
        });

        if (!res.ok || !res.body) {
          const detail = (await res.json().catch(() => null)) as { error?: string } | null;
          throw new Error(detail?.error ?? `Request failed (${res.status}).`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = decoder.decode(value, { stream: true });
          if (!chunk) continue;
          // Only ever mutate the final message — the one being streamed.
          setMessages((prev) => {
            const next = [...prev];
            const last = next[next.length - 1];
            next[next.length - 1] = { ...last, content: last.content + chunk };
            return next;
          });
        }
      } catch (err) {
        // Stopping deliberately is not an error; leave whatever streamed in.
        if ((err as Error).name !== "AbortError") {
          setError((err as Error).message);
          // Drop the empty assistant bubble so a failure doesn't leave a blank
          // turn sitting in the transcript.
          setMessages((prev) =>
            prev[prev.length - 1]?.role === "assistant" && !prev[prev.length - 1].content
              ? prev.slice(0, -1)
              : prev,
          );
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [messages, streaming],
  );

  const empty = messages.length === 0;

  // A definite height, not min-height: the message list is
  // `flex-1 overflow-y-auto`, and flex-1 only produces an internal scroll when
  // the column it sits in has a resolved height. With min-h the column just
  // grows and the whole page scrolls instead, pushing the composer off the
  // bottom of the screen — the one thing a chat surface must never do. The
  // 9rem subtracted is the admin Container's vertical padding plus the
  // shortcut row above this component.
  return (
    <div className="flex h-[calc(100dvh-9rem)] flex-col">
      <div ref={scrollRef} className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-1 pb-6">
          {empty ? (
            <EmptyState
              configured={configured}
              onPick={(prompt) => {
                if (configured) void send(prompt);
              }}
            />
          ) : (
            <div className="flex flex-col gap-6 pt-2">
              {messages.map((message, index) => (
                <MessageRow
                  key={index}
                  message={message}
                  // Only the last assistant turn can be mid-stream, and only
                  // then does an empty body mean "thinking" rather than "blank".
                  thinking={streaming && index === messages.length - 1 && !message.content}
                />
              ))}
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}
        </div>
      </div>

      {/* Composer: the column's non-scrolling bottom row, so it stays put
          while the transcript above it moves. Not `fixed` — that would escape
          the admin shell's content column and run under the sidebar rail. */}
      <div className="shrink-0 bg-background pt-2">
        <div className="mx-auto w-full max-w-3xl">
          <div className="flex items-end gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm focus-within:border-foreground/25">
            <textarea
              ref={textareaRef}
              value={draft}
              rows={1}
              disabled={!configured}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                // Enter sends, Shift+Enter newlines — the convention every
                // chat surface uses. IME composition must not send early.
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send(draft);
                }
              }}
              placeholder={configured ? "Ask Gatsby…" : "Gatsby is not configured"}
              aria-label="Message Gatsby"
              className="max-h-[200px] min-h-9 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
            />
            {streaming ? (
              <Button
                size="icon"
                variant="outline"
                aria-label="Stop generating"
                onClick={() => abortRef.current?.abort()}
                className="rounded-full"
              >
                <Square className="size-3.5 fill-current" />
              </Button>
            ) : (
              <Button
                size="icon"
                aria-label="Send message"
                disabled={!configured || !draft.trim()}
                onClick={() => void send(draft)}
                className="rounded-full"
              >
                <ArrowUp />
              </Button>
            )}
          </div>
          <p className="px-2 pb-3 pt-2 text-center text-xs text-muted-foreground">
            Gatsby assists — it never changes records on its own. Check anything that matters.
          </p>
        </div>
      </div>
    </div>
  );
}

function MessageRow({ message, thinking }: { message: ChatMessage; thinking: boolean }) {
  if (message.role === "user") {
    // User turns are a bubble on the right; assistant turns are unboxed prose
    // on the left. The asymmetry is what makes a long reply readable — boxing
    // both sides turns a page of text into a page of borders.
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl bg-muted px-4 py-2.5 text-sm text-foreground">
          {message.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <GatsbyMark className="mt-0.5 size-5 shrink-0 opacity-80" />
      <div className="min-w-0 flex-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
        {thinking ? <ThinkingDots /> : message.content}
      </div>
    </div>
  );
}

/** Shown between "request sent" and "first token arrived" — on a cold model
 *  that gap is a second or two of nothing, which reads as a dead button. */
function ThinkingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" aria-label="Gatsby is thinking">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="size-1.5 animate-pulse rounded-full bg-muted-foreground"
          style={{ animationDelay: `${i * 160}ms` }}
        />
      ))}
    </span>
  );
}

function EmptyState({
  configured,
  onPick,
}: {
  configured: boolean;
  onPick: (prompt: string) => void;
}) {
  return (
    <div className="flex flex-col items-center gap-6 py-16 text-center">
      <GatsbyMark className="size-10 opacity-90" priority />
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">
          {configured ? "What are we working on?" : "Gatsby is not configured"}
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {configured
            ? "Agendas, announcements, club duplicates, paperwork questions."
            : "Add OPENROUTER_API_KEY to .env.local and restart the dev server."}
        </p>
      </div>

      {configured && (
        <div className="grid w-full gap-2 sm:grid-cols-2">
          {SUGGESTIONS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onPick(prompt)}
              className={cn(
                "rounded-xl border border-border bg-card px-3.5 py-3 text-left text-sm text-muted-foreground",
                "transition-colors hover:border-foreground/20 hover:bg-accent hover:text-foreground",
              )}
            >
              {prompt}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
