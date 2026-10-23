"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import type { RecapLine } from "@/lib/types";
import { dismissRecapAction } from "./actions";

/** What changed since the student's last visit: at most 4 lines. Hidden on a
 *  first visit (`since` null) or when nothing is new. Dismiss moves the
 *  last-seen stamp server-side and hides the card at once. */
export function RecapCard({ since, lines }: { since: string | null; lines: RecapLine[] }) {
  const [hidden, setHidden] = useState(false);
  const [, startTransition] = useTransition();

  if (hidden || since === null || lines.length === 0) return null;

  function dismiss() {
    setHidden(true);
    startTransition(async () => {
      await dismissRecapAction();
    });
  }

  return (
    <section className="flex items-start justify-between gap-3 rounded-lg border border-border bg-background p-4">
      <div className="flex min-w-0 flex-col gap-2">
        <ul className="flex flex-col gap-1">
          {lines.slice(0, 4).map((l) => (
            <li key={l.kind} className="text-sm text-foreground">{l.text}</li>
          ))}
        </ul>
        <Link href="/me#history" className="text-sm text-foreground underline underline-offset-2 hover:no-underline">
          See all
        </Link>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss"
        className="-m-2 flex size-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
