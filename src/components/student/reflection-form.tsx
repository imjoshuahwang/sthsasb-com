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

/** "How did it go?" for one attended shift. Dismiss is remembered per shift in this browser.
 *  A saved reflection shows as text with Edit (no dismiss) until the 7-day window closes. */
export function ReflectionForm({ signupId, title, initial }: { signupId: string; title: string; initial?: string | null }) {
  const stored = useSyncExternalStore(() => () => {}, () => wasDismissed(signupId), () => false);
  const [gone, setGone] = useState(false);
  const [saved, setSaved] = useState(initial ?? "");
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(saved);
  const [pending, startTransition] = useTransition();

  if (gone || (stored && !saved)) return null;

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
      setSaved(r.reflection ?? text.trim());
      setEditing(false);
    });
  }

  const reading = Boolean(saved) && !editing;

  return (
    <section className="flex flex-col gap-3 border-y border-border py-4" aria-label="How did it go?">
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm text-foreground">How did it go?</h2>
          <p className="truncate text-xs text-muted-foreground">{title}</p>
        </div>
        {reading ? (
          <Button size="sm" variant="ghost" onClick={() => { setText(saved); setEditing(true); }}>Edit</Button>
        ) : saved ? null : (
          <Button size="sm" variant="ghost" onClick={dismiss} disabled={pending}>Dismiss</Button>
        )}
      </div>
      {reading ? (
        <p className="text-sm break-words text-foreground">{saved}</p>
      ) : (
        <>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX}
            aria-label="How did it go?"
            className="min-h-16"
          />
          <div className="flex gap-2">
            <Button size="sm" onClick={save} loading={pending} disabled={!text.trim()}>Save</Button>
            {saved ? <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={pending}>Cancel</Button> : null}
          </div>
        </>
      )}
    </section>
  );
}
