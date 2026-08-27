"use client";

import { useState, useTransition } from "react";
import { ExternalLinkIcon, PresentationIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { buildTodaysDeckAction } from "@/app/admin/slides/actions";

/** One click -> today's agenda deck, ready to present. */
export function SlidesButton() {
  const [pending, startTransition] = useTransition();
  const [deck, setDeck] = useState<{ url: string; title: string; slideCount: number } | null>(null);

  function build() {
    startTransition(async () => {
      const result = await buildTodaysDeckAction();
      if (!result.ok || !result.url) {
        toast.error(result.error ?? "Couldn't build the deck.");
        return;
      }
      for (const w of result.warnings) toast.warning(w);
      setDeck({ url: result.url, title: result.title ?? "Today's deck", slideCount: result.slideCount ?? 0 });
      toast.success("Deck ready");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button size="sm" onClick={build} disabled={pending}>
        <PresentationIcon />
        {pending ? "Building…" : "Build today's slides"}
      </Button>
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
