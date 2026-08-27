// The one place sthsasb.com talks to a language model.
//
// Constraints, all deliberate:
//  - Cerebras first when configured, OpenRouter second. Both are optional.
//  - A hard `max_tokens` ceiling, because the output is one short paragraph
//    plus at most three links — there is no use case here for a long answer.
//  - No key, a timeout, a rate limit or a bad response all degrade to the
//    deterministic router in ./router.ts rather than to an error. Gatsby going
//    quiet must never make the site less usable.
//  - The model is never given the ability to act. It rewrites prose around a
//    destination list the router already chose. Mr. Pham's stated posture is
//    "AI assists, it never decides", and this is that posture in code.

// Cerebras deprecated llama-3.3-70b in February 2026 and recommends this
// current OpenAI-compatible model instead. GATSBY_MODEL remains the escape
// hatch if Mr. Pham wants to change it without a deploy.
const CEREBRAS_DEFAULT_MODEL = "gpt-oss-120b";
const OPENROUTER_DEFAULT_MODEL = "stealth/ox-alpha";
const MAX_OUTPUT_TOKENS = 400;
const TIMEOUT_MS = 9000;

export function gatsbyModelName(): string {
  return process.env.GATSBY_MODEL ?? (process.env.CEREBRAS_API_KEY ? CEREBRAS_DEFAULT_MODEL : OPENROUTER_DEFAULT_MODEL);
}

export function gatsbyConfigured(): boolean {
  return Boolean(process.env.CEREBRAS_API_KEY || process.env.OPENROUTER_API_KEY);
}

export interface ModelReply {
  text: string;
  model: string;
}

/** Returns null on any failure — callers fall back to rule-written prose. */
export async function askModel(system: string, user: string): Promise<ModelReply | null> {
  const cerebrasKey = process.env.CEREBRAS_API_KEY;
  const key = cerebrasKey ?? process.env.OPENROUTER_API_KEY;
  if (!key) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(
      cerebrasKey ? "https://api.cerebras.ai/v1/chat/completions" : "https://openrouter.ai/api/v1/chat/completions",
      {
      method: "POST",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(cerebrasKey ? {} : {
          "HTTP-Referer": process.env.NEXT_PUBLIC_SITE_URL ?? "https://sthsasb.com",
          "X-Title": "sthsasb.com — Gatsby",
        }),
      },
      body: JSON.stringify({
        model: gatsbyModelName(),
        max_tokens: MAX_OUTPUT_TOKENS,
        temperature: 0.2,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      },
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) return null;
    return { text: text.trim(), model: data?.model ?? gatsbyModelName() };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The system prompt. Short on purpose: a long prompt on a free model spends
 * the context window on instructions instead of on the actual question.
 */
export const GATSBY_SYSTEM = [
  "You are Gatsby, the front door of sthsasb.com — the Santa Teresa High School ASB site.",
  "A person tells you what they are trying to get done. You answer in at most three sentences,",
  "in plain language, and you never invent numbers, names, dates or policies.",
  "If the CONTEXT block below does not contain a fact, say you don't have it.",
  "You do not take actions and you never claim to have taken one.",
  "You never ask a follow-up question — you give your best read and let them correct you.",
].join(" ");
