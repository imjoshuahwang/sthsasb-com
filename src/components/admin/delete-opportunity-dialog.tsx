"use client";

import { useState, useTransition } from "react";
import { Trash2Icon } from "lucide-react";
import { toast } from "sonner";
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
import { deleteShiftWarning } from "@/components/admin/opportunity-planner/planner-guards";
import { deleteOpportunityAction } from "@/app/admin/actions";

export function DeleteOpportunityDialog({
  opportunityId,
  title,
  confirmed = 0,
  waitlist = 0,
}: {
  opportunityId: string;
  title: string;
  confirmed?: number;
  waitlist?: number;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    startTransition(async () => {
      const result = await deleteOpportunityAction(opportunityId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Deleted "${title}"`);
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" />}>
        <Trash2Icon className="text-muted-foreground" />
        <span className="sr-only">Delete {title}</span>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete &quot;{title}&quot;?</DialogTitle>
          <DialogDescription>
            {deleteShiftWarning(confirmed, waitlist)}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={confirmDelete} loading={pending}>
            {pending ? "Deleting…" : "Delete"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
