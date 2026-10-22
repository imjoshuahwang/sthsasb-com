"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { issueResetCodeAction } from "@/app/admin/hours/actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";

/** Any approved staff: issues a one-time 6-digit code (15 minutes, single use)
 *  that the student enters at /login/reset. Shown once; only its hash is stored.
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
  const [formError, setFormError] = useState<string | null>(null);
  const [issued, setIssued] = useState<{ email: string; code: string } | null>(null);
  const { pending, run } = useAdminAction();

  function submit() {
    const email = (fixedEmail ?? targetEmail).trim().toLowerCase();
    if (!email.includes("@")) {
      setFormError("Enter a valid account email.");
      return;
    }
    setFormError(null);
    setIssued(null);
    void run(() => issueResetCodeAction(email)).then((result) => {
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      setIssued({ email, code: result.data.code });
    });
  }

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex flex-col gap-3">
      <div>
        <h3 className="text-sm font-medium text-foreground">Reset password</h3>
        <p className="text-xs text-muted-foreground">
          Get a one-time code for a locked-out student and read it to them. It works once for 15
          minutes; they enter it at /login/reset and choose a new password.
        </p>
      </div>
      <FormErrorSummary id="reset-password-error" error={formError} />
      <div className="flex flex-wrap items-end gap-2">
        {fixedEmail ? null : (
          <div className="flex flex-col gap-1">
            <Label htmlFor="reset-email" className="text-xs">Student email (required)</Label>
            <Input
              id="reset-email"
              type="email"
              value={targetEmail}
              placeholder="name@students.esuhsd.org"
              required
              aria-describedby="reset-password-error"
              onChange={(e) => { setTargetEmail(e.target.value); if (formError) setFormError(null); }}
              className="h-8 w-56"
            />
          </div>
        )}
        <Button size="sm" type="submit" loading={pending} data-motion="submit-pending">
          {pending ? "Getting code…" : "Get reset code"}
        </Button>
      </div>
      {issued ? (
        <p className="text-sm text-foreground" role="status">
          Code for {issued.email}: <strong className="font-mono text-lg tracking-widest">{issued.code}</strong>
          {" "}(shown once, expires in 15 minutes)
        </p>
      ) : null}
    </form>
  );
}
