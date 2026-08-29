"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetPasswordAction } from "@/app/admin/hours/actions";

/** Scoped to one student — lives on their detail page now (moved off the
 *  hours sheet, which had a free-text email field for no reason). Admin-only;
 *  callers gate rendering on session.isAdmin since resetPasswordAction does
 *  too and a staff member would only see a control that always errors. */
export function PasswordResetCard({ email }: { email: string }) {
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    if (password.length < 8) {
      toast.error("Enter a password of at least 8 characters.");
      return;
    }
    startTransition(async () => {
      const result = await resetPasswordAction(email, password);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Password reset for ${email}`);
      setPassword("");
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-muted/20 p-4 ring-1 ring-foreground/10">
      <div>
        <h3 className="text-sm font-medium text-foreground">Reset password</h3>
        <p className="text-xs text-muted-foreground">
          For a locked-out student — there&apos;s no self-serve reset yet. Set a new
          password and relay it to {email} directly; they&apos;ll need to sign in again.
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="reset-password" className="text-xs">New password</Label>
          <Input
            id="reset-password"
            type="text"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="New password"
            minLength={8}
            className="h-8 w-48"
          />
        </div>
        <Button size="sm" onClick={submit} disabled={pending}>
          {pending ? "Resetting…" : "Reset password"}
        </Button>
      </div>
    </div>
  );
}
