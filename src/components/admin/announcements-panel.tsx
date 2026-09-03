"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shell/empty-state";
import { createAnnouncementAction, deleteAnnouncementAction } from "@/app/admin/actions";
import { cn } from "@/lib/utils";
import type { Announcement, AnnouncementKind } from "@/lib/types";

const KIND_OPTIONS: { value: AnnouncementKind; label: string }[] = [
  { value: "info", label: "Info" },
  { value: "event", label: "Event" },
  { value: "urgent", label: "Urgent" },
];

const KIND_STYLES: Record<AnnouncementKind, string> = {
  info: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  event: "bg-purple-500/10 text-purple-700 dark:text-purple-400",
  urgent: "bg-red-500/10 text-red-700 dark:text-red-400",
};

function KindBadge({ kind }: { kind: AnnouncementKind }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium capitalize leading-none",
        KIND_STYLES[kind],
      )}
    >
      {kind}
    </span>
  );
}

/** The lines that land on the daily deck. Add one, remove one — that's it. */
export function AnnouncementsPanel({ announcements }: { announcements: Announcement[] }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<AnnouncementKind>("info");
  const [activeUntil, setActiveUntil] = useState("");
  const [newlyPostedBody, setNewlyPostedBody] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const newlyPostedId = newlyPostedBody === null
    ? null
    : announcements.find((announcement) => announcement.body === newlyPostedBody)?.id ?? null;

  function add() {
    const text = body.trim();
    if (!text) return;
    startTransition(async () => {
      const result = await createAnnouncementAction(text, activeUntil || null, kind);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setNewlyPostedBody(text);
      setBody("");
      setActiveUntil("");
      setKind("info");
      router.refresh();
    });
  }

  function remove(id: string) {
    setRemovingId(id);
    startTransition(async () => {
      const result = await deleteAnnouncementAction(id);
      if (!result.ok) {
        setRemovingId(null);
        toast.error(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* Grid, not flex-wrap: wrapping left the kind/date/post trio orphaned on a
          half-empty second row at narrow widths. Below `sm` each control is its
          own full-width row instead. */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(12rem,1fr)_auto_auto_auto]">
        <Input
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="New announcement"
          className="h-8"
        />
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as AnnouncementKind)}
          aria-label="Announcement kind"
          className="h-8 rounded-md border border-input bg-transparent px-2 text-sm"
        >
          {KIND_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        <Input
          type="date"
          value={activeUntil}
          onChange={(e) => setActiveUntil(e.target.value)}
          aria-label="Expires on (optional)"
          className="h-8 sm:w-[9.5rem]"
        />
        <Button size="sm" onClick={add} disabled={!body.trim()} loading={pending}>
          Post
        </Button>
      </div>
      {announcements.length === 0 ? (
        <EmptyState
          title="No announcements posted yet"
          hint="Anything you post here lands on today's deck and the student home page."
          className="py-8"
        />
      ) : (
        <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border">
          {announcements.map((a) => (
            <li
              key={a.id}
              className={cn(
                "t-announcement-row flex items-center justify-between gap-2 px-3 py-2 text-sm",
                a.id === newlyPostedId && "t-announcement-enter",
                a.id === removingId && "t-announcement-exiting",
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <KindBadge kind={a.kind} />
                <span className="truncate text-foreground">{a.body}</span>
                {a.activeUntil ? (
                  <span className="shrink-0 text-xs text-muted-foreground">until {a.activeUntil}</span>
                ) : null}
              </span>
              <button
                type="button"
                onClick={() => remove(a.id)}
                aria-label={`Remove announcement: ${a.body}`}
                className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
              >
                <XIcon className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
