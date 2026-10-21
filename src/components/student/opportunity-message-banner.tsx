"use client";

import { useState } from "react";
import { Bell, ChevronDown } from "lucide-react";
import type { Announcement, StudentMessage } from "@/lib/types";
import { Button } from "@/components/ui/button";

const messageTimestampFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", // school time; keeps server and client text identical
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function formatMessageTimestamp(at: string): string {
  return messageTimestampFormatter.format(new Date(at));
}

/** The student board deliberately keeps messages in one expandable notice:
 * the board stays focused on signups, while explanations for changes cannot
 * be missed or mistaken for a card description. */
export function OpportunityMessageBanner({
  messages, announcements,
}: { messages: StudentMessage[]; announcements: Announcement[] }) {
  const [expanded, setExpanded] = useState(false);
  const updates = [
    ...messages.map((message) => ({ id: `message:${message.id}`, body: message.body, at: message.createdAt, label: "Message from Mr. Pham" })),
    ...announcements.map((announcement) => ({ id: `announcement:${announcement.id}`, body: announcement.body, at: announcement.createdAt, label: "General announcement" })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (updates.length === 0) return null;

  return (
    <section className="overflow-hidden rounded-xl border border-primary/25 bg-primary/5" aria-live="polite">
      <button type="button" onClick={() => setExpanded((open) => !open)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-primary/5">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><Bell className="size-4" /></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-foreground">New message from Mr. Pham</span><span className="block truncate text-xs text-muted-foreground">{updates[0].body}</span></span>
        <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && <div className="border-t border-primary/15 px-4 py-2"><ul className="divide-y divide-border/70">
        {updates.map((update) => <li key={update.id} className="py-3"><p className="text-xs font-medium text-primary">{update.label}</p><p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{update.body}</p><p className="mt-1 text-xs text-muted-foreground">{formatMessageTimestamp(update.at)}</p></li>)}
      </ul><Button variant="ghost" size="sm" className="mt-1" onClick={() => setExpanded(false)}>Close messages</Button></div>}
    </section>
  );
}
