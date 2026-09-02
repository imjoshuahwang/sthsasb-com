"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  deactivateStudentAction, deleteStudentAction, restoreStudentAction,
} from "@/app/admin/students/actions";
import type { AccountStatus } from "@/lib/types";

const STATUS_LABEL: Record<AccountStatus, string> = {
  active: "Active",
  deactivated: "Deactivated",
  deleted: "Deleted",
};

/**
 * Admin-only — callers gate rendering on session.isAdmin, same as
 * PasswordResetCard.
 *
 * Deactivate is a single click with no confirm step, on purpose: it's
 * instantly reversible from this same card, which is what makes "no
 * confirm" safe instead of reckless — undo, not a dialog, is the safety
 * net for a mis-tap. Delete and restore both re-confirm the ACTING admin's
 * OWN password (never the student's), because letting a removed account
 * back in is exactly as sensitive as removing it was.
 */
export function StudentStatusCard({
  email,
  status,
}: {
  email: string;
  status: AccountStatus | "none";
}) {
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"delete" | "restore" | null>(null);
  const [password, setPassword] = useState("");

  if (status === "none") return null; // no account exists yet — nothing to change

  function deactivate() {
    startTransition(async () => {
      const result = await deactivateStudentAction(email);
      if (!result.ok) toast.error(result.error);
      else toast.success("Deactivated — sign-in is blocked. Restore any time from here.");
    });
  }

  function confirm() {
    if (!password) {
      toast.error("Enter your password to confirm.");
      return;
    }
    const action = mode === "delete" ? deleteStudentAction : restoreStudentAction;
    startTransition(async () => {
      const result = await action(email, password);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(mode === "delete" ? "Deleted." : "Restored.");
      setMode(null);
      setPassword("");
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-muted/20 p-4 ring-1 ring-foreground/10">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-foreground">Account status</h3>
        <Badge variant={status === "active" ? "secondary" : "destructive"}>{STATUS_LABEL[status]}</Badge>
      </div>

      {mode ? (
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor="status-confirm-password" className="text-xs">
              Your password, to {mode} this account
            </Label>
            <Input
              id="status-confirm-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-8 w-48"
              autoFocus
              onKeyDown={(e) => e.key === "Enter" && confirm()}
            />
          </div>
          <Button
            size="sm"
            variant={mode === "delete" ? "destructive" : "default"}
            onClick={confirm}
            disabled={pending}
          >
            {pending ? "Working…" : `Confirm ${mode}`}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => { setMode(null); setPassword(""); }}
            disabled={pending}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {status === "active" ? (
            <>
              <Button size="sm" variant="outline" onClick={deactivate} disabled={pending}>
                {pending ? "Working…" : "Deactivate"}
              </Button>
              <Button size="sm" variant="destructive" onClick={() => setMode("delete")} disabled={pending}>
                Delete
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => setMode("restore")} disabled={pending}>
              Restore account
            </Button>
          )}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {status === "active"
          ? "Blocks sign-in without touching their signups, hours, or history."
          : "Can't sign in right now. Restoring needs your password."}
      </p>
    </div>
  );
}
