"use client";

import { useState } from "react";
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
import { renameStudentAction, changeStudentEmailAction } from "@/app/admin/students/actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";

/** Identity edits only: rename and change sign-in email. Password reset and
 *  permanent delete live in the page's Danger section (one UI each).
 *
 *  Email needs a login account — `hasAccount` is false for a roster/import-only
 *  person, in which case it is disabled but Name (a directory correction) works. */
export function StudentSettingsDialog({
  email, name, hasAccount,
}: { email: string; name: string; hasAccount: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { pending, run } = useAdminAction();

  const [nameValue, setNameValue] = useState(name);
  const [emailValue, setEmailValue] = useState(email);

  function reset() {
    setNameValue(name);
    setEmailValue(email);
  }

  async function saveName() {
    const trimmed = nameValue.trim();
    if (!trimmed) {
      toast.error("Enter a name.");
      return;
    }
    const result = await run(() => renameStudentAction(email, trimmed));
    if (!result.ok) toast.error(result.error);
    else toast.success("Name updated.");
  }

  async function saveEmail() {
    const trimmed = emailValue.trim().toLowerCase();
    if (!trimmed.includes("@") || trimmed === email) return;
    const result = await run(() => changeStudentEmailAction(email, trimmed));
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success("Email updated.");
    setOpen(false);
    router.push(`/admin/students/${encodeURIComponent(result.data.email)}`);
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
        <SettingsIcon className="size-4" /> Edit
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit student</DialogTitle>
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
        </div>

        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
