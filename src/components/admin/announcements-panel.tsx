"use client";

import { useState, useTransition } from "react";
import { XIcon } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { createAnnouncementAction, deleteAnnouncementAction } from "@/app/admin/actions";
import type { Announcement } from "@/lib/types";

/** The lines that land on the daily deck. Add one, remove one — that's it. */
export function AnnouncementsPanel({ announcements }: { announcements: Announcement[] }) {
  const [body, setBody] = useState("");
  const [pending, startTransition] = useTransition();

  function add() {
    const text = body.trim();
    if (!text) return;
    startTransition(async () => {
      const result = await createAnnouncementAction(text);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setBody("");
    });
  }

  function remove(id: string) {
    startTransition(async () => {
      const result = await deleteAnnouncementAction(id);
      if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Input
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && add()}
          placeholder="New announcement"
          className="h-8"
        />
        <Button size="sm" onClick={add} disabled={pending || !body.trim()}>
          Post
        </Button>
      </div>
      {announcements.length === 0 ? null : (
        <ul className="flex flex-col gap-1">
          {announcements.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 text-sm">
              <span className="text-foreground">{a.body}</span>
              <button
                type="button"
                onClick={() => remove(a.id)}
                aria-label={`Remove announcement: ${a.body}`}
                className="text-muted-foreground transition-colors hover:text-destructive"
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
