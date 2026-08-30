"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, ArrowUp, Loader2, Sparkles } from "lucide-react";
import { starterGoals } from "@/lib/gatsby/router";
import { cn } from "@/lib/utils";
import type { Role } from "@/lib/types";

interface Destination { label: string; href: string; why: string }
interface Answer {
  read: string;
  answer: string | null;
  destinations: Destination[];
  usedModel: boolean;
  model?: string;
  note?: string | null;
  usage?: { used: number; limit: number };
}

/**
 * The Gatsby surface, shared by the slide-out panel and the full /gatsby tab.
 *
 * Shaped as "state your goal → get a read, an answer and a door", not as a
 * chat log. There's no message history on purpose: a transcript invites people
 * to treat it as a conversation partner, and this thing's whole job is to end
 * the interaction by putting you somewhere useful.
 */
export function GatsbyConsole({
  role,
  compact = false,
  hideSuggestions = false,
  onNavigate,
}: {
  role: Role;
  compact?: boolean;
  /** The full /gatsby page gives the input room to breathe instead — the chips are a compact-panel affordance. */
  hideSuggestions?: boolean;
  onNavigate?: () => void;
}) {
  const [goal, setGoal] = useState("");
  const [pending, setPending] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ask(text: string) {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/gatsby/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: trimmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setError(data.error ?? "Gatsby couldn't answer."); return; }
      setAnswer(data as Answer);
    } catch {
      setError("Gatsby is offline. The menus still work.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={cn("flex flex-col gap-4", compact ? "text-sm" : "")}>
      <form
        onSubmit={(e) => { e.preventDefault(); ask(goal); }}
        className={cn(
          "flex items-end gap-2 rounded-xl bg-card ring-1 ring-border focus-within:ring-2 focus-within:ring-foreground/70",
          compact ? "p-2" : "p-3",
        )}
      >
        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(goal); }
          }}
          rows={compact ? 2 : 6}
          placeholder="What are you trying to get done?"
          className={cn(
            "min-h-0 w-full resize-none bg-transparent text-foreground outline-none placeholder:text-muted-foreground",
            compact ? "px-2 py-1.5 text-sm" : "px-2 py-2 text-base",
          )}
        />
        <button
          type="submit"
          disabled={pending || !goal.trim()}
          aria-label="Ask Gatsby"
          className={cn(
            "mb-1 flex shrink-0 items-center justify-center rounded-lg bg-foreground text-background transition-opacity disabled:opacity-30",
            compact ? "size-8" : "size-10",
          )}
        >
          {pending ? <Loader2 className={cn("animate-spin", compact ? "size-4" : "size-5")} /> : <ArrowUp className={cn(compact ? "size-4" : "size-5")} />}
        </button>
      </form>

      {!hideSuggestions && !answer && !pending && (
        <div className="flex flex-wrap gap-1.5">
          {starterGoals(role).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { setGoal(s); ask(s); }}
              className="rounded-full px-2.5 py-1 text-xs text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {answer && (
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 26 }}
          className="flex flex-col gap-3"
        >
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">{answer.read}</p>
          </div>

          {answer.answer && (
            <p className="text-sm leading-relaxed text-foreground">{answer.answer}</p>
          )}

          {answer.destinations.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {answer.destinations.map((d) => (
                <Link
                  key={d.href + d.label}
                  href={d.href}
                  onClick={onNavigate}
                  className="group flex items-start gap-2 rounded-lg px-2.5 py-2 ring-1 ring-border transition-colors hover:bg-muted"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{d.label}</span>
                    {d.why && <span className="block text-xs text-muted-foreground">{d.why}</span>}
                  </span>
                  <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                </Link>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground">
            <span>{answer.usedModel ? `Answered from live data · ${answer.model ?? "model"}` : "no model call — routed locally"}</span>
            {answer.usage && <span>{answer.usage.used}/{answer.usage.limit} today</span>}
            <button
              type="button"
              onClick={() => { setAnswer(null); setGoal(""); }}
              className="underline-offset-2 hover:underline"
            >
              ask something else
            </button>
          </div>

          {answer.note && <p className="text-xs text-muted-foreground">{answer.note}</p>}
        </motion.div>
      )}
    </div>
  );
}
