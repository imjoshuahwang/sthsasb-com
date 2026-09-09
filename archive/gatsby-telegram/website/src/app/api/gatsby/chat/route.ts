// The native Gatsby chat endpoint. POST a conversation, get a stream of plain
// text tokens back.
//
// Deliberately NOT part of the Gatsby *bridge* (the sibling routes under
// /api/gatsby/* that a bot calls with a shared secret). Those are machine-to-
// machine and gated by GATSBY_SHARED_SECRET; this one is called by a signed-in
// human's browser and is gated by the session cookie instead. Two different
// callers, two different gates — sharing requireGatsbyAuth() here would mean
// shipping a bearer token to the client.
//
// It mirrors that file's refusal posture though: no OPENROUTER_API_KEY means
// 503 with an explanation, never an unauthenticated upstream call and never a
// silent success with a canned reply.
//
// No SDK. OpenRouter speaks the OpenAI chat-completions wire format, which is
// SSE over plain fetch — `data: {json}\n\n` lines terminated by `data: [DONE]`.
// Parsing that by hand is ~30 lines and avoids a dependency whose only job
// would be those 30 lines.

import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { gatsbyModel } from "@/lib/gatsby/model";
import { createOpenRouterTextStream } from "@/lib/gatsby/openrouter-stream";
import { gatsbySystemPrompt } from "@/lib/gatsby/prompt";
import { readBoundedJson, RequestBodyTooLargeError } from "@/lib/gatsby/request-body";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

/** Caps what one request can cost. A runaway client loop against a paid API is
 *  the failure mode worth bounding; these are generous for a chat turn. */
const MAX_MESSAGES = 40;
const MAX_CHARS_PER_MESSAGE = 8000;
const MAX_TOTAL_MESSAGE_CHARS = 48_000;
const MAX_REQUEST_BYTES = 128 * 1024;
const MAX_OUTPUT_TOKENS = 1200;
const OPENROUTER_TIMEOUT_MS = 60_000;

// Per-staff-account rate limit on the one route here that bills real money
// per request. This is gated by session cookie (see the staff check below),
// not the Gatsby bridge's shared bearer secret, so — unlike the rest of
// src/app/api/gatsby/** — a real per-user key (the signed-in staff email) is
// available to key the limiter on, rather than having to share one bucket
// across the whole bridge's caller pool.
//
// TODO(P0-audit): same caveat as the login lockout in src/app/login/actions.ts
// — this `Map` lives in one server process's memory, resets on every cold
// start, and is NOT shared across instances. On a multi-instance/serverless
// deploy an attacker (or just an enthusiastic staff member) fanning requests
// across instances effectively gets a higher limit than intended, and a
// redeploy resets everyone's counter to zero. No Redis/KV or other shared
// store is wired into this project (see wave 1B's audit — checked, none
// exists), so durable cross-instance rate limiting is out of scope for this
// pass. Follow-up: wire a durable/shared counter (Upstash Redis, or a
// Supabase-backed window check) before relying on this for real cost control
// in a multi-instance deploy.
const CHAT_RATE_LIMIT_MAX = 20;
const CHAT_RATE_LIMIT_WINDOW_MS = 60 * 1000;
const chatRequestCounts = new Map<string, { count: number; resetAt: number }>();

function isChatRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = chatRequestCounts.get(key);
  if (!entry || now > entry.resetAt) {
    chatRequestCounts.set(key, { count: 1, resetAt: now + CHAT_RATE_LIMIT_WINDOW_MS });
    return false;
  }
  if (entry.count >= CHAT_RATE_LIMIT_MAX) return true;
  entry.count += 1;
  return false;
}

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

function badRequest(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}

export async function POST(req: NextRequest) {
  // 1. Staff gate. Same rule as the /admin/* layout: this chat is not for
  //    students, and an unauthenticated caller must never reach OpenRouter on
  //    the school's key.
  const session = await getSession();
  if (!session?.isStaff) {
    return NextResponse.json({ error: "Staff sign-in required." }, { status: 401 });
  }

  // 2. Configuration gate, before any parsing — so an unconfigured deployment
  //    gives the same clear answer no matter what was posted.
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Gatsby chat is not configured: OPENROUTER_API_KEY is unset. Add a key from openrouter.ai/keys to .env.local and restart the server.",
      },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await readBoundedJson(req, MAX_REQUEST_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json({ error: "Chat request is too large." }, { status: 413 });
    }
    return badRequest("Body must be JSON.");
  }

  const raw = (body as { messages?: unknown })?.messages;
  if (!Array.isArray(raw) || raw.length === 0) {
    return badRequest("Expected a non-empty `messages` array.");
  }
  if (raw.length > MAX_MESSAGES) {
    return badRequest(`Conversation too long (max ${MAX_MESSAGES} messages).`);
  }

  const messages: IncomingMessage[] = [];
  let totalChars = 0;
  for (const entry of raw) {
    const role = (entry as IncomingMessage)?.role;
    const content = (entry as IncomingMessage)?.content;
    // The system message is built server-side from glm.md and is not something
    // the client gets to supply or override — that would be a prompt-injection
    // hole wearing a request body.
    if (role !== "user" && role !== "assistant") {
      return badRequest("Each message role must be 'user' or 'assistant'.");
    }
    if (typeof content !== "string" || !content.trim()) {
      return badRequest("Each message needs non-empty string content.");
    }
    if (content.length > MAX_CHARS_PER_MESSAGE) {
      return badRequest(`Each message is limited to ${MAX_CHARS_PER_MESSAGE} characters.`);
    }
    totalChars += content.length;
    if (totalChars > MAX_TOTAL_MESSAGE_CHARS) {
      return badRequest(`Conversation is limited to ${MAX_TOTAL_MESSAGE_CHARS} characters.`);
    }
    messages.push({ role, content });
  }

  // Invalid requests do not consume the paid-call allowance. From this point
  // on, a successful request can reach OpenRouter and incur model cost.
  if (isChatRateLimited(session.email)) {
    return NextResponse.json(
      { error: "Too many chat requests. Wait a minute and try again." },
      { status: 429 },
    );
  }

  const [model, system] = await Promise.all([gatsbyModel(), gatsbySystemPrompt()]);

  let upstream: Response;
  try {
    upstream = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        // OpenRouter attributes usage on its dashboard by these two. Neither
        // is required; both make the school's spend legible per-app.
        "http-referer": process.env.NEXT_PUBLIC_APP_URL || "https://sthsasb.com",
        "x-title": "STHS ASB — Gatsby",
      },
      body: JSON.stringify({
        model,
        stream: true,
        max_tokens: MAX_OUTPUT_TOKENS,
        messages: [{ role: "system", content: system }, ...messages],
      }),
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(OPENROUTER_TIMEOUT_MS)]),
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Could not reach OpenRouter: ${(error as Error).message}` },
      { status: 502 },
    );
  }

  if (!upstream.ok || !upstream.body) {
    // Surface upstream's own message (bad key, no credit, unknown model) —
    // it is far more actionable than "something went wrong", and this endpoint
    // is staff-only so there is no user to leak provider detail to.
    const detail = await upstream.text().catch(() => "");
    let message = detail.slice(0, 500);
    try {
      message = (JSON.parse(detail) as { error?: { message?: string } })?.error?.message ?? message;
    } catch {
      /* not JSON — the raw text is the best available detail */
    }
    return NextResponse.json(
      { error: `OpenRouter refused the request (${upstream.status}): ${message || "no detail"}` },
      { status: 502 },
    );
  }

  // 3. Re-stream as plain UTF-8 text, not SSE. The client only ever wants the
  //    assistant's tokens, so unwrapping the envelope here keeps the browser
  //    side to `for await (chunk of reader)` with no parser at all.
  const stream = createOpenRouterTextStream(upstream.body);

  return new Response(stream, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-content-type-options": "nosniff",
      "cache-control": "no-store",
      // Tells any intermediary proxy not to buffer the response, which would
      // turn a streaming reply into one long pause and then a wall of text.
      "x-accel-buffering": "no",
    },
  });
}
