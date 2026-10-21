"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { resetPasswordAction } from "@/app/admin/hours/actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import { MIN_PASSWORD_LENGTH, passwordError } from "./student-detail-model";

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
  const [formError, setFormError] = useState<string | null>(null);
  const { pending, run } = useAdminAction();

  function submit() {
    const email = (fixedEmail ?? targetEmail).trim().toLowerCase();
    if (!email.includes("@")) {
      setFormError("Enter a valid account email.");
      return;
    }
    const tooShort = passwordError(password);
    if (tooShort) {
      setFormError(tooShort);
      return;
    }
    setFormError(null);
    void run(() => resetPasswordAction(email, password)).then((result) => {
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(`Password reset for ${email}.`);
      setPassword("");
    });
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-3"
    >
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
      <FormErrorSummary id="reset-password-error" error={formError} />
      <div className="flex flex-wrap items-end gap-2">
        {fixedEmail ? null : (
          <div className="flex flex-col gap-1">
            <Label htmlFor="reset-email" className="text-xs">Account email (required)</Label>
            <Input
              id="reset-email"
              type="email"
              value={targetEmail}
              placeholder="name@esuhsd.org"
              required
              aria-invalid={formError && !targetEmail.includes("@") ? true : undefined}
              aria-describedby="reset-password-error"
              onChange={(e) => {
                setTargetEmail(e.target.value);
                if (formError) setFormError(null);
              }}
              className="h-8 w-56"
            />
          </div>
        )}
        <div className="flex flex-col gap-1">
          <Label htmlFor="reset-password" className="text-xs">New password (required)</Label>
          <Input
            id="reset-password"
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (formError) setFormError(null);
            }}
            placeholder="New password"
            minLength={MIN_PASSWORD_LENGTH}
            required
            autoComplete="new-password"
            aria-invalid={formError && passwordError(password) ? true : undefined}
            aria-describedby="reset-password-error"
            className="h-8 w-48"
          />
        </div>
        <Button size="sm" type="submit" loading={pending} data-motion="submit-pending">
          {pending ? "Resetting…" : "Reset password"}
        </Button>
      </div>
    </form>
  );
}
