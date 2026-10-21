"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { approveStaffAction, rejectStaffAction } from "@/app/admin/settings/actions";

export function PendingStaffCard({ pending }: { pending: { email: string; name: string }[] }) {
  const [busy, startTransition] = useTransition();

  function decide(email: string, approve: boolean) {
    startTransition(async () => {
      const result = await (approve ? approveStaffAction(email) : rejectStaffAction(email));
      if (!result.ok) toast.error(result.error);
      else toast.success(`${approve ? "Approved" : "Rejected"} ${email}.`);
    });
  }

  if (pending.length === 0) {
    return <p className="text-sm text-muted-foreground">No staff accounts are waiting for approval.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {pending.map((a) => (
        <li key={a.email} className="flex items-center justify-between gap-3 rounded-xl bg-muted/20 p-3 ring-1 ring-foreground/10">
          <span className="min-w-0 text-sm">
            <span className="block truncate text-foreground">{a.name}</span>
            <span className="block truncate text-muted-foreground">{a.email}</span>
          </span>
          <span className="flex shrink-0 gap-2">
            <Button size="sm" disabled={busy} onClick={() => decide(a.email, true)}>Approve</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => decide(a.email, false)}>Reject</Button>
          </span>
        </li>
      ))}
    </ul>
  );
}
