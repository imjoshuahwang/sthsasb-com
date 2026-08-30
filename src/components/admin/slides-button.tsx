"use client";

import { useEffect, useState, useTransition } from "react";
import { AlertTriangleIcon, ExternalLinkIcon, PresentationIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buildTodaysDeckAction } from "@/app/admin/slides/actions";
import { cn } from "@/lib/utils";

// No server-side progress signal exists (buildTodaysDeckAction is a single
// request/response against the Slides/Drive APIs) so this simulates one:
// animate toward ~90% over a plausible build duration, hold there if the
// request runs long, then snap to 100% the moment it actually resolves.
const ESTIMATED_DURATION_MS = 5000;
const HOLD_AT = 90;

/** One click -> today's agenda deck, ready to present. */
export function SlidesButton() {
  const [pending, startTransition] = useTransition();
  const [deck, setDeck] = useState<{ url: string; title: string; slideCount: number } | null>(null);
  const [progress, setProgress] = useState(0);
  // Separate from the toast: a toast disappears on its own, so a failure
  // (most commonly the service account not being configured yet) needs a
  // state that stays on screen until the next attempt, not just a spinner
  // that quietly resets to nothing.
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pending) return;
    const start = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(HOLD_AT, Math.round((elapsed / ESTIMATED_DURATION_MS) * HOLD_AT));
      setProgress(pct);
    }, 150);
    return () => clearInterval(interval);
  }, [pending]);

  function build() {
    setProgress(4);
    setError(null);
    startTransition(async () => {
      const result = await buildTodaysDeckAction();
      if (!result.ok || !result.url) {
        setProgress(0);
        const message = result.error ?? "Couldn't build the deck.";
        setError(message);
        toast.error(message);
        return;
      }
      setProgress(100);
      for (const w of result.warnings) toast.warning(w);
      setDeck({ url: result.url, title: result.title ?? "Today's deck", slideCount: result.slideCount ?? 0 });
      toast.success("Deck ready");
      // Let the bar visibly reach 100% before it disappears.
      setTimeout(() => setProgress(0), 400);
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex flex-col gap-1.5">
        <Button size="sm" onClick={build} disabled={pending}>
          <PresentationIcon />
          {pending ? "Building…" : "Build today's slides"}
        </Button>
        {pending || progress > 0 ? (
          <div className="h-1 w-32 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full bg-primary transition-[width] duration-150 ease-out")}
              style={{ width: `${progress}%` }}
            />
          </div>
        ) : null}
        {error ? (
          <p className="flex max-w-72 items-start gap-1 text-xs text-destructive">
            <AlertTriangleIcon className="mt-0.5 size-3 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        ) : null}
      </div>
      {deck ? (
        <a
          href={deck.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
        >
          {deck.title} · {deck.slideCount} slides
          <ExternalLinkIcon className="size-3.5" />
        </a>
      ) : null}
    </div>
  );
}
