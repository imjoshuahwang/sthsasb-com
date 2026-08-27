"use client";

import { useState, useTransition } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { CheckIcon, KeyRoundIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PasswordResetRequest } from "@/lib/types";
import { approveResetAction, denyResetAction } from "@/app/admin/actions";
import { cn } from "@/lib/utils";

/**
 * The headline feature: yay/nay on password resets. Approving shows the temp
 * password immediately, front and center ("Tell Ana: saints482"), and it
 * stays visible in "Recently approved" below so Pham can find it again if a
 * student asks twice — that list is server data (PasswordResetRequest.tempPassword),
 * so it survives a page refresh, not just this component's local state.
 */
export function ResetsPanel({
  pending,
  recentlyApproved,
}: {
  pending: PasswordResetRequest[];
  recentlyApproved: PasswordResetRequest[];
}) {
  const [justApproved, setJustApproved] = useState<PasswordResetRequest | null>(null);

  return (
    <div className="flex flex-col gap-4">
      {justApproved && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <KeyRoundIcon className="size-4 shrink-0 text-primary" />
            <span className="text-foreground">
              Tell <span className="font-medium">{justApproved.name}</span>: their new password is
            </span>
            <code className="rounded-md bg-background px-2 py-0.5 font-mono text-sm font-semibold ring-1 ring-foreground/10">
              {justApproved.tempPassword}
            </code>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setJustApproved(null)}>
            Got it
          </Button>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Password resets</CardTitle>
          <CardDescription>
            {pending.length === 0
              ? "No pending requests — you're all caught up."
              : `${pending.length} student${pending.length === 1 ? "" : "s"} waiting on you.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              New requests show up here the moment a student asks.
            </p>
          ) : (
            pending.map((r) => <PendingRow key={r.id} request={r} onApproved={setJustApproved} />)
          )}
        </CardContent>
      </Card>

      {recentlyApproved.length > 0 && (
        <Card size="sm">
          <CardHeader>
            <CardTitle className="text-sm">Recently approved</CardTitle>
            <CardDescription>Look a password up again if a student asks twice.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-1.5">
            {recentlyApproved.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/40 px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-medium text-foreground">{r.name}</span>{" "}
                  <span className="text-muted-foreground">{r.email}</span>
                </span>
                <span className="flex items-center gap-2">
                  {r.tempPassword && (
                    <code className="rounded bg-background px-1.5 py-0.5 font-mono text-xs font-semibold ring-1 ring-foreground/10">
                      {r.tempPassword}
                    </code>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {r.decidedAt ? format(new Date(r.decidedAt), "MMM d, h:mm a") : ""}
                  </span>
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function PendingRow({
  request,
  onApproved,
}: {
  request: PasswordResetRequest;
  onApproved: (r: PasswordResetRequest) => void;
}) {
  const [pending, startTransition] = useTransition();

  function approve() {
    startTransition(async () => {
      const result = await approveResetAction(request.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      onApproved(result.data);
      toast.success(`Approved — ${result.data.name}'s new password is ${result.data.tempPassword}`);
    });
  }

  function deny() {
    startTransition(async () => {
      const result = await denyResetAction(request.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Denied ${request.name}'s request`);
    });
  }

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5",
        pending && "opacity-60",
      )}
    >
      <div>
        <p className="text-sm font-medium text-foreground">{request.name}</p>
        <p className="text-xs text-muted-foreground">
          {request.email} · asked{" "}
          {formatDistanceToNow(new Date(request.requestedAt), { addSuffix: true })}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button size="sm" variant="destructive" disabled={pending} onClick={deny}>
          <XIcon />
          Deny
        </Button>
        <Button size="sm" disabled={pending} onClick={approve}>
          <CheckIcon />
          Approve
        </Button>
      </div>
    </div>
  );
}
