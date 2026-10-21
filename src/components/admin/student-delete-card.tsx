"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { permanentlyDeleteStudentAction } from "@/app/admin/students/actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";

/** Permanent delete: needs the student's name typed AND the acting admin's own password. */
export function StudentDeleteCard({ email, name, hasAccount }: { email: string; name: string; hasAccount: boolean }) {
  const router = useRouter();
  const { pending, run } = useAdminAction();
  const [confirmName, setConfirmName] = useState("");
  const [password, setPassword] = useState("");
  const canDelete = confirmName.trim().toLowerCase() === name.trim().toLowerCase() && password.length > 0;

  async function deleteAccount() {
    if (!canDelete) return;
    const result = await run(() => permanentlyDeleteStudentAction(email, confirmName, password));
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`${name} permanently deleted.`);
    router.push("/admin/students");
  }

  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium text-destructive">Permanently delete student</p>
      {hasAccount ? (
        <>
          <p className="text-xs text-muted-foreground">
            Type <strong className="text-foreground">{name}</strong> and your own password to confirm. This permanently
            removes their account, signups, hours, requests, profile, and private notes. It cannot be undone.
          </p>
          <Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} placeholder={name}
            className="h-9 w-full sm:max-w-xs" aria-label="Type the student's name to confirm deletion" />
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password"
            autoComplete="current-password" className="h-9 w-full sm:max-w-xs" aria-label="Your password to confirm deletion" />
          <Button variant="destructive" size="sm" disabled={!canDelete} loading={pending} onClick={deleteAccount} className="self-start">
            {pending ? "Deleting…" : "Permanently delete student"}
          </Button>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          No account exists to delete yet. {name.split(" ")[0]} only shows up from roster/hours data so far.
        </p>
      )}
    </div>
  );
}
