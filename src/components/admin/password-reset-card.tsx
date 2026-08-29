"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resetPasswordAction } from "@/app/admin/hours/actions";

/** Admin-only; callers gate rendering on session.isAdmin since
 *  resetPasswordAction does too and a staff member would only see a control
 *  that always errors.
 *
 *  Two shapes, one component:
 *   - `email` given (the student detail page's usage): target is fixed and
 *     shown as text, matching the original per-student card.
 *   - `email` omitted (the /admin/settings usage): target is a free-text
 *     field, since settings has no student in scope — this is the same
 *     resetPasswordAction underneath, just reachable for any account
 *     (staff included) from one general-purpose place instead of only from
 *     a specific student's page. */
export function PasswordResetCard({ email: fixedEmail }: { email?: string }) {
  const [targetEmail, setTargetEmail] = useState(fixedEmail ?? "");
  const [password, setPassword] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    const email = (fixedEmail ?? targetEmail).trim().toLowerCase();
    if (!email.includes("@")) {
      toast.error("Enter a valid email.");
      return;
    }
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
          {fixedEmail
            ? <>For a locked-out student — there&apos;s no self-serve reset yet. Set a new
                password and relay it to {fixedEmail} directly; they&apos;ll need to sign
                in again.</>
            : <>For a locked-out student or staff member — there&apos;s no self-serve
                reset yet. Set a new password and relay it to them directly; they&apos;ll
                need to sign in again.</>}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {fixedEmail ? null : (
          <div className="flex flex-col gap-1">
            <Label htmlFor="reset-email" className="text-xs">Account email</Label>
            <Input
              id="reset-email"
              type="email"
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              placeholder="name@esuhsd.org"
              className="h-8 w-56"
            />
          </div>
        )}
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
