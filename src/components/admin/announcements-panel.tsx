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
import {
  ANNOUNCEMENT_MAX_LENGTH,
  announcementExpiryText,
  todayForDateInput,
  validateAnnouncement,
} from "./announcements-model";
import { FormErrorSummary } from "@/components/ui/form-feedback";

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
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const newlyPostedId = newlyPostedBody === null
    ? null
    : announcements.find((announcement) => announcement.body === newlyPostedBody)?.id ?? null;

  function add() {
    const validated = validateAnnouncement(body, activeUntil);
    if (validated.error) {
      setFormError(validated.error);
      return;
    }
    const text = validated.text;
    setFormError(null);
    startTransition(async () => {
      const result = await createAnnouncementAction(text, activeUntil || null, kind);
      if (!result.ok) {
        setFormError(result.error);
        toast.error(`Couldn’t post announcement: ${result.error}`);
        return;
      }
      setNewlyPostedBody(text);
      setBody("");
      setActiveUntil("");
      setKind("info");
      toast.success("Announcement posted.");
      router.refresh();
    });
  }

  function remove(id: string) {
    setRemovingId(id);
    startTransition(async () => {
      const result = await deleteAnnouncementAction(id);
      if (!result.ok) {
        setRemovingId(null);
        toast.error(`Couldn’t remove announcement: ${result.error}`);
        return;
      }
      setConfirmingId(null);
      toast.success("Announcement removed.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      {/* Grid, not flex-wrap: wrapping left the kind/date/post trio orphaned on a
          half-empty second row at narrow widths. Below `sm` each control is its
          own full-width row instead. */}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
        className="flex flex-col gap-2"
      >
        <FormErrorSummary id="announcement-form-error" error={formError} />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(12rem,1fr)_auto_auto_auto]">
        <Input
          id="announcement-body"
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            if (formError) setFormError(null);
          }}
          placeholder="New announcement"
          required
          maxLength={ANNOUNCEMENT_MAX_LENGTH}
          aria-label="Announcement text, required"
          aria-invalid={formError ? true : undefined}
          aria-describedby="announcement-body-help announcement-form-error"
          data-motion="field-focus"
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
          id="announcement-expiry"
          type="date"
          value={activeUntil}
          min={todayForDateInput()}
          onChange={(e) => {
            setActiveUntil(e.target.value);
            if (formError) setFormError(null);
          }}
          aria-label="Expires on, optional"
          aria-describedby="announcement-expiry-help announcement-form-error"
          data-motion="date-picker"
          className="h-8 sm:w-[9.5rem]"
        />
        <Button size="sm" type="submit" loading={pending} data-motion="submit-pending">
          Post
        </Button>
        </div>
        <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <p id="announcement-body-help">Required · up to {ANNOUNCEMENT_MAX_LENGTH} characters.</p>
          <p id="announcement-expiry-help">Optional. Expiry follows the local school day, not UTC.</p>
        </div>
      </form>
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
                  <span className="shrink-0 text-xs text-muted-foreground" title={announcementExpiryText(a.activeUntil)}>
                    {announcementExpiryText(a.activeUntil)}
                  </span>
                ) : null}
              </span>
              {confirmingId === a.id ? (
                <span className="flex shrink-0 items-center gap-1.5" role="group" aria-label={`Confirm removal of announcement: ${a.body}`}>
                  <span className="text-xs text-destructive">Remove?</span>
                  <Button size="xs" variant="destructive" onClick={() => remove(a.id)} loading={removingId === a.id}>Remove</Button>
                  <Button size="xs" variant="ghost" disabled={pending} onClick={() => setConfirmingId(null)}>Cancel</Button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingId(a.id)}
                  aria-label={`Remove announcement: ${a.body}`}
                  title="Remove announcement"
                  className="flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <XIcon className="size-4" aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
