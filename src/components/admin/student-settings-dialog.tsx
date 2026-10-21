"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { SettingsIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { renameStudentAction, changeStudentEmailAction, permanentlyDeleteStudentAction } from "@/app/admin/students/actions";
import { resetPasswordAction } from "@/app/admin/hours/actions";

/** One consolidated place for the handful of destructive/identity-changing
 *  student actions (rename, change email, reset password, delete) that used
 *  to be spread across separate always-visible cards on the student detail
 *  page. Permanent deletion is gated by typing the student's current name;
 *  the server verifies that same confirmation before removing their records.
 *
 *  Email/password/delete only make sense once a login account exists —
 *  `hasAccount` is false for a roster/import-only person who hasn't
 *  registered yet, in which case those three are disabled but Name (a
 *  roster-directory correction, not a login change) still works. */
export function StudentSettingsDialog({
  email, name, hasAccount,
}: { email: string; name: string; hasAccount: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const [nameValue, setNameValue] = useState(name);
  const [emailValue, setEmailValue] = useState(email);
  const [password, setPassword] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const [deletePassword, setDeletePassword] = useState("");

  function reset() {
    setDeletePassword("");
    setNameValue(name);
    setEmailValue(email);
    setPassword("");
    setConfirmName("");
  }

  function saveName() {
    const trimmed = nameValue.trim();
    if (!trimmed) {
      toast.error("Enter a name.");
      return;
    }
    startTransition(async () => {
      const result = await renameStudentAction(email, trimmed);
      if (!result.ok) toast.error(result.error);
      else toast.success("Name updated.");
    });
  }

  function saveEmail() {
    const trimmed = emailValue.trim().toLowerCase();
    if (!trimmed.includes("@") || trimmed === email) return;
    startTransition(async () => {
      const result = await changeStudentEmailAction(email, trimmed);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Email updated.");
      setOpen(false);
      router.push(`/admin/students/${encodeURIComponent(result.data.email)}`);
    });
  }

  function submitPassword() {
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
      toast.success("Password reset.");
      setPassword("");
    });
  }

  const canDelete = confirmName.trim().toLowerCase() === name.trim().toLowerCase();

  function deleteAccount() {
    if (!canDelete || !deletePassword) return;
    startTransition(async () => {
      const result = await permanentlyDeleteStudentAction(email, confirmName, deletePassword);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${name} permanently deleted.`);
      setOpen(false);
      router.push("/admin/students");
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) reset();
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <SettingsIcon className="size-4" /> Settings
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Student settings</DialogTitle>
          <DialogDescription>{name} · {email}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="settings-name">Name</Label>
            <div className="flex gap-2">
              <Input id="settings-name" value={nameValue} onChange={(e) => setNameValue(e.target.value)} className="h-9" />
              <Button
                size="sm"
                onClick={saveName}
                disabled={!nameValue.trim() || nameValue.trim() === name}
                loading={pending}
              >
                Save
              </Button>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="settings-email">Email</Label>
            <div className="flex gap-2">
              <Input
                id="settings-email"
                type="email"
                value={emailValue}
                onChange={(e) => setEmailValue(e.target.value)}
                disabled={!hasAccount}
                className="h-9"
              />
              <Button
                size="sm"
                onClick={saveEmail}
                disabled={!hasAccount || pending || !emailValue.trim().includes("@") || emailValue.trim().toLowerCase() === email}
              >
                Save
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {hasAccount
                ? "Changes their sign-in address; they'll need to sign in again."
                : "They haven't created an account yet, so there's no sign-in address to change."}
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="settings-password">New password</Label>
            <div className="flex gap-2">
              <Input
                id="settings-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="New password"
                minLength={8}
                disabled={!hasAccount}
                className="h-9"
              />
              <Button size="sm" onClick={submitPassword} disabled={!hasAccount || pending}>
                Reset
              </Button>
            </div>
            {!hasAccount ? (
              <p className="text-xs text-muted-foreground">No account yet, so there&apos;s no password to reset.</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3">
            <p className="text-sm font-medium text-destructive">Permanently delete student</p>
            {hasAccount ? (
              <>
                <p className="text-xs text-muted-foreground">
                  Type <strong className="text-foreground">{name}</strong> below to confirm. This permanently removes
                  their account, signups, hours, requests, profile, and private notes. It cannot be undone.
                </p>
                <Input
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  placeholder={name}
                  className="h-9"
                  aria-label="Type the student's name to confirm deletion"
                />
                <Input
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Your password"
                  className="h-9"
                  aria-label="Your password to confirm deletion"
                />
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={!canDelete || !deletePassword}
                  loading={pending}
                  onClick={deleteAccount}
                  className="self-start"
                >
                  {pending ? "Deleting…" : "Permanently Delete Student"}
                </Button>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">
                No account exists to delete yet — {name.split(" ")[0]} only shows up from roster/hours data so far.
              </p>
            )}
          </div>
        </div>

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
