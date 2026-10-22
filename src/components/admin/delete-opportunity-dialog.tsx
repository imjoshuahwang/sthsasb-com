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
import { archiveOpportunityAction, deleteOpportunityAction } from "@/app/admin/actions";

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
  // Set when the database refused the delete because of signups or credit.
  const [refusal, setRefusal] = useState<string | null>(null);

  function confirmDelete() {
    startTransition(async () => {
      const result = await deleteOpportunityAction(opportunityId);
      if (!result.ok) {
        if (result.error.includes("Archive it instead")) setRefusal(result.error);
        else toast.error(result.error);
        return;
      }
      toast.success(`Deleted "${title}"`);
      setOpen(false);
    });
  }

  function archive() {
    startTransition(async () => {
      const result = await archiveOpportunityAction(opportunityId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Archived "${title}"`);
      setRefusal(null);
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
            {refusal ?? deleteShiftWarning(confirmed, waitlist)}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          {refusal ? (
            <Button onClick={archive} loading={pending}>
              {pending ? "Archiving…" : "Archive"}
            </Button>
          ) : (
            <Button variant="destructive" onClick={confirmDelete} loading={pending}>
              {pending ? "Deleting…" : "Delete"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
