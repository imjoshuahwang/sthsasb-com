"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { TriageCard } from "@/lib/types";

/** "Approve all N" for the hours-request deck: the confirm lists every name and
 *  hour amount so the batch is never a blind tap. */
export function TriageBulkApprove({
  cards,
  busy,
  onApprove,
}: {
  cards: TriageCard[];
  busy: boolean;
  onApprove: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  if (cards.length < 2) return null;
  const total = cards.reduce((sum, c) => sum + (c.hours ?? 0), 0);

  async function confirm() {
    setOpen(false);
    await onApprove();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="min-h-11 text-sm font-medium text-foreground underline-offset-2 hover:underline"
      >
        Approve all {cards.length}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Approve {cards.length} requests, +{total}h?
            </DialogTitle>
          </DialogHeader>
          <ul aria-label="Requests to approve" className="flex max-h-72 flex-col overflow-y-auto text-sm">
            {cards.map((c) => (
              <li key={c.id} className="flex items-baseline justify-between gap-3 border-t border-border py-2">
                <span className="text-foreground">{c.studentName}</span>
                <span className="tabular-nums text-muted-foreground">+{c.hours}h</span>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={confirm} disabled={busy}>
              Approve {cards.length}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
