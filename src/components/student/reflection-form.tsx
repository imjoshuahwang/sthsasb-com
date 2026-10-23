"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { saveShiftReflection } from "./actions";

const MAX = 280;
const key = (id: string) => `gatsby:reflection-dismissed:${id}`;

function wasDismissed(id: string): boolean {
  try { return window.localStorage.getItem(key(id)) === "1"; } catch { return false; }
}

/** "How did it go?" for one attended shift. Dismiss is remembered per shift in this browser. */
export function ReflectionForm({ signupId, title }: { signupId: string; title: string }) {
  const stored = useSyncExternalStore(() => () => {}, () => wasDismissed(signupId), () => false);
  const [gone, setGone] = useState(false);
  const [text, setText] = useState("");
  const [pending, startTransition] = useTransition();

  if (gone || stored) return null;

  function dismiss() {
    try { window.localStorage.setItem(key(signupId), "1"); } catch { /* remembered for this visit only */ }
    setGone(true);
  }

  function save() {
    startTransition(async () => {
      const r = await saveShiftReflection(signupId, text);
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      toast.success("Saved.");
      setGone(true);
    });
  }

  return (
    <section className="flex flex-col gap-3 border-y border-border py-4" aria-label="How did it go?">
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm text-foreground">How did it go?</h2>
          <p className="truncate text-xs text-muted-foreground">{title}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={dismiss} disabled={pending}>Dismiss</Button>
      </div>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={MAX}
        aria-label="How did it go?"
        className="min-h-16"
      />
      <div>
        <Button size="sm" onClick={save} loading={pending} disabled={!text.trim()}>Save</Button>
      </div>
    </section>
  );
}
