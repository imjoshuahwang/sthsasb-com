"use client";

import { useState, useSyncExternalStore } from "react";
import { ChevronDown } from "lucide-react";
import type { Announcement, AnnouncementKind, StudentMessage } from "@/lib/types";
import { unseenCount } from "@/lib/my-hours";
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

const SEEN_KEY = "sasb-messages-seen-at";
const seenListeners = new Set<() => void>();

// Seen state is per browser: the newest message timestamp the student opened.
function readSeen(): string | null {
  try { return localStorage.getItem(SEEN_KEY); } catch { return null; }
}
function writeSeen(at: string) {
  try { localStorage.setItem(SEEN_KEY, at); } catch { /* private mode: stays unseen */ }
  seenListeners.forEach((l) => l());
}
function subscribeSeen(cb: () => void) {
  seenListeners.add(cb);
  return () => { seenListeners.delete(cb); };
}

type Tone = "urgent" | "event" | "info";
// Kind is a typographic cue (label word and rule weight), not a colour fill.
const KIND_LABEL: Record<Tone, string> = { urgent: "Urgent", event: "Event", info: "Notice" };
const KIND_RULE: Record<Tone, string> = { urgent: "border-l-destructive", event: "border-l-primary", info: "border-l-border" };

/** The student board deliberately keeps messages in one expandable notice:
 * the board stays focused on signups, while explanations for changes cannot
 * be missed or mistaken for a card description. */
export function OpportunityMessageBanner({
  messages, announcements,
}: { messages: StudentMessage[]; announcements: Announcement[] }) {
  const [expanded, setExpanded] = useState(false);
  const seenAt = useSyncExternalStore(subscribeSeen, readSeen, () => null);
  const updates = [
    ...messages.map((message) => ({ id: `message:${message.id}`, body: message.body, at: message.createdAt, label: "Message from Mr. Pham", tone: "info" as Tone })),
    ...announcements.map((announcement: Announcement) => ({
      id: `announcement:${announcement.id}`, body: announcement.body, at: announcement.createdAt,
      label: `General announcement · ${KIND_LABEL[announcement.kind as AnnouncementKind]}`, tone: announcement.kind as Tone,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (updates.length === 0) return null;

  const unseen = unseenCount(updates, seenAt);
  const toggle = () => {
    if (!expanded) writeSeen(updates[0].at);
    setExpanded((open) => !open);
  };

  return (
    <section className="border-y border-border" aria-live="polite">
      <button type="button" onClick={toggle} aria-expanded={expanded} className="focus-ring flex w-full items-center gap-3 py-3 text-left">
        <span className="min-w-0 flex-1">
          <span className="label block text-muted-foreground">
            {unseen > 0 ? `${unseen} new from Mr. Pham` : "Messages from Mr. Pham"}
          </span>
          <span className={`mt-0.5 block truncate text-sm text-foreground ${unseen > 0 ? "font-medium" : ""}`}>{updates[0].body}</span>
        </span>
        <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>
      {expanded && (
        <div className="pb-2">
          <ul className="divide-y divide-border">
            {updates.map((update) => (
              <li key={update.id} className={`border-l-2 py-3 pl-3 ${KIND_RULE[update.tone]}`}>
                <p className="label text-muted-foreground">{update.label}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{update.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">{formatMessageTimestamp(update.at)}</p>
              </li>
            ))}
          </ul>
          <Button variant="ghost" size="sm" className="mt-1" onClick={() => setExpanded(false)}>Close messages</Button>
        </div>
      )}
    </section>
  );
}
