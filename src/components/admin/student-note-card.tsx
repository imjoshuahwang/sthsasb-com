"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ADVISOR_LABEL } from "@/lib/copy";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { sendStudentNoteAction } from "@/app/admin/students/actions";

export function StudentNoteCard({ email }: { email: string }) {
  const [body, setBody] = useState("");
  const [pending, startTransition] = useTransition();
  function send() {
    startTransition(async () => {
      const result = await sendStudentNoteAction(email, body);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setBody("");
      toast.success("Note sent to the student's Opportunities tab.");
    });
  }
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div><h3 className="text-sm font-medium text-foreground">Message student</h3><p className="text-xs text-muted-foreground">Shows as a new message from {ADVISOR_LABEL} on their Opportunities tab.</p></div>
      <div className="grid gap-1.5"><Label htmlFor="student-note">Note</Label><Textarea id="student-note" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write an update or explanation…" /></div>
      <div><Button size="sm" onClick={send} disabled={!body.trim()} loading={pending}>{pending ? "Sending…" : "Send note"}</Button></div>
    </section>
  );
}
