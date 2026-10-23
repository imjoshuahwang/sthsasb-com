"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { issueCalendarFeedAction } from "./actions";

export function webcalUrl(url: string): string {
  return url.replace(/^https?:/, "webcal:");
}

/** Presentational half: no state, so it renders the same on server and in tests. */
export function CalendarFeedView({
  hasLink,
  url,
  pending,
  onIssue,
  onCopy,
}: {
  hasLink: boolean;
  /** The full feed URL, present only right after it was made. */
  url: string | null;
  pending: boolean;
  onIssue: () => void;
  onCopy: () => void;
}) {
  return (
    <section className="flex flex-col gap-3 border-t border-border pt-6" aria-labelledby="calendar-feed-heading">
      <h2 id="calendar-feed-heading" className="label text-muted-foreground">Calendar feed</h2>
      {url ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor="calendar-feed-url" className="text-xs">Your private link (shown once)</Label>
          <div className="flex gap-2">
            <Input
              id="calendar-feed-url"
              readOnly
              value={url}
              className="h-9 font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button size="sm" variant="outline" onClick={onCopy}>Copy</Button>
          </div>
          <a href={webcalUrl(url)} className="text-sm text-foreground underline underline-offset-2 hover:no-underline">
            Add to my calendar
          </a>
        </div>
      ) : null}
      <div>
        <Button size="sm" variant={hasLink || url ? "outline" : "default"} onClick={onIssue} loading={pending}>
          {hasLink || url ? "Regenerate link" : "Get calendar link"}
        </Button>
      </div>
    </section>
  );
}

export function CalendarFeed({ hasLink }: { hasLink: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [made, setMade] = useState(hasLink);
  const [pending, startTransition] = useTransition();

  function issue() {
    if (made && !window.confirm("The old link stops working. Make a new one?")) return;
    startTransition(async () => {
      const result = await issueCalendarFeedAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setUrl(result.url);
      setMade(true);
    });
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied.");
    } catch {
      toast.error("Couldn't copy. Select the link and copy it.");
    }
  }

  return <CalendarFeedView hasLink={made} url={url} pending={pending} onIssue={issue} onCopy={copy} />;
}
