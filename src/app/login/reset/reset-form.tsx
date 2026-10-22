"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { redeemResetCode } from "./actions";

export function ResetForm() {
  const [state, action, pending] = useActionState(redeemResetCode, undefined);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormErrorSummary id="reset-error" error={state?.error ?? null} />
      <div className="flex flex-col gap-1">
        <Label htmlFor="email">School email</Label>
        <Input id="email" name="email" type="email" autoComplete="username" required />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="code">6-digit code</Label>
        <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="password">New password</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required />
      </div>
      <Button type="submit" loading={pending}>Set new password</Button>
    </form>
  );
}
