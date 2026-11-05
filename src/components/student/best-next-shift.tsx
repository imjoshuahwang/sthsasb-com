"use client";

import { useState } from "react";
import { OpportunityRow } from "@/components/cards/opportunity-row";
import type { OpportunityWithCounts } from "@/lib/types";

export function BestNextShift({ shifts, gap }: { shifts: OpportunityWithCounts[]; gap: number }) {
  const [open, setOpen] = useState(false);
  if (gap <= 0) return <p className="text-sm text-muted-foreground">You&apos;re on track</p>;
  return (
    <section aria-label="Best next shift" className="border-y border-border py-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}
        className="label hit focus-ring text-foreground">Best next shift</button>
      {open ? shifts.length ? (
        <ol className="divide-y divide-border">
          {shifts.map((shift) => <OpportunityRow key={shift.id} opportunity={shift} hasSession
            existingSignup={null} returnTo="/" />)}
        </ol>
      ) : <p className="py-4 text-sm text-muted-foreground">No shifts available. <a className="underline" href="#board">View board</a></p> : null}
    </section>
  );
}
