"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { UserPlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addWalkInAction } from "@/app/admin/signups/actions";

/** "Someone showed up who never signed up." Adds them straight onto this
 * event's roster (via db.signUp) so the hours stay linked to the event
 * instead of a hand-adjustment on the Hours tab that loses that link. */
export function SignupsAddWalkinDialog({
  opportunityId,
  opportunityTitle,
  atCapacity,
}: {
  opportunityId: string;
  opportunityTitle: string;
  atCapacity: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const result = await addWalkInAction(opportunityId, name, email);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Added ${name} to the roster — mark them attended below.`);
      setName("");
      setEmail("");
      setOpen(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setName("");
          setEmail("");
        }
      }}
    >
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <UserPlusIcon />
        Add a walk-in
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a walk-in to {opportunityTitle}</DialogTitle>
          <DialogDescription>
            For someone who showed up without signing up online. They&apos;ll
            be added to this roster so their hours stay linked to this event.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="walkin-name">Name</Label>
            <Input
              id="walkin-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
              autoFocus
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="walkin-email">Email</Label>
            <Input
              id="walkin-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="student@stu.esuhsd.org"
            />
          </div>
          {atCapacity && (
            <p className="text-sm text-muted-foreground">
              This event is at capacity — adding this student will raise
              capacity by 1 so they land on the confirmed roster and can be
              marked attended right away.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending || !name.trim() || !email.trim()}>
            {pending ? "Adding…" : "Add to roster"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
