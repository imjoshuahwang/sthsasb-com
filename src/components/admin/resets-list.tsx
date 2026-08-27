"use client";

import { useState, useTransition } from "react";
import { format, formatDistanceToNowStrict } from "date-fns";
import { Check, MessageSquare, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState } from "@/components/shell/empty-state";
import { decideResetAction } from "@/app/admin/ops-actions";
import { cn } from "@/lib/utils";
import type { PasswordReset } from "@/lib/types";

/**
 * The district's default password format, spelled out.
 *
 * "Your password was reset" without saying what to is a second support
 * request, usually delivered in person during passing period. The template
 * below is the one Mr. Pham dictates out loud anyway; putting it in the box
 * pre-filled means the common case is one click.
 */
const DEFAULT_PASSWORD = "E@stside";

const TEMPLATES: { id: string; label: string; text: string }[] = [
  {
    id: "default",
    label: "Reset to default",
    text: `Your password has been reset to the default: ${DEFAULT_PASSWORD} — capital E, the @ symbol, then "stside". Sign in and change it right away.`,
  },
  {
    id: "come-see-me",
    label: "Come see me",
    text: "Come by Room 803 before school or at lunch and I'll reset it with you — I need to check it's really you first.",
  },
  {
    id: "already-works",
    label: "Try again first",
    text: "Try signing in once more — a few of these turned out to be a caps-lock issue. If it still fails, request again and say what the error says.",
  },
];

export function ResetsList({ pending, decided }: { pending: PasswordReset[]; decided: PasswordReset[] }) {
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium tracking-tight text-foreground">
          Waiting on you {pending.length > 0 && <span className="font-mono text-muted-foreground">({pending.length})</span>}
        </h2>
        {pending.length === 0 ? (
          <EmptyState title="Nothing pending." hint="Requests appear here the moment a student asks from the sign-in screen." />
        ) : (
          <div className="flex flex-col gap-2">
            {pending.map((r) => (
              <ResetCard key={r.id} reset={r} />
            ))}
          </div>
        )}
      </section>

      {decided.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-medium tracking-tight text-foreground">Already decided</h2>
          <div className="overflow-hidden rounded-xl ring-1 ring-border">
            {decided.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0">
                <span
                  className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
                    r.status === "approved"
                      ? "bg-[#f0fdf4] text-[#15803d] ring-[#bbf7d0]"
                      : "bg-muted text-muted-foreground ring-border",
                  )}
                >
                  {r.status === "approved" ? "Approved" : "Denied"}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">{r.studentName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{r.message ?? "—"}</span>
                </span>
                <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                  {r.decidedAt ? format(new Date(r.decidedAt), "MMM d, h:mm a") : ""}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function ResetCard({ reset }: { reset: PasswordReset }) {
  const [message, setMessage] = useState(TEMPLATES[0].text);
  const [pending, startTransition] = useTransition();

  function decide(status: "approved" | "denied") {
    startTransition(async () => {
      const res = await decideResetAction(reset.id, status, message);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`${status === "approved" ? "Approved" : "Denied"} — ${reset.studentName} has been told.`);
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{reset.studentName}</p>
          <p className="truncate font-mono text-[11px] text-muted-foreground">{reset.studentEmail}</p>
          <p className="mt-1 text-sm text-muted-foreground">&ldquo;{reset.reason}&rdquo;</p>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
          {formatDistanceToNowStrict(new Date(reset.requestedAt))} ago
        </span>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <MessageSquare className="size-3.5 text-muted-foreground" />
          <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Message to send</span>
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setMessage(t.text)}
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] transition-colors ring-1",
                message === t.text
                  ? "bg-foreground text-background ring-foreground"
                  : "text-muted-foreground ring-border hover:bg-muted hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={2} className="text-sm" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => decide("approved")} disabled={pending || message.trim().length < 3}>
          <Check className="size-3.5" /> Approve &amp; send
        </Button>
        <Button size="sm" variant="outline" onClick={() => decide("denied")} disabled={pending || message.trim().length < 3}>
          <X className="size-3.5" /> Deny &amp; send
        </Button>
        <p className="text-xs text-muted-foreground">
          The message lands in {reset.studentName.split(" ")[0]}&apos;s thread on this site.
        </p>
      </div>
    </div>
  );
}
