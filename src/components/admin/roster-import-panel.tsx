"use client";

import { useState, useTransition } from "react";
import { UploadCloudIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { importRosterAction, type ImportRosterResult } from "@/app/admin/import/actions";

/** One button: loads the real ASB roster (students + staff) and their
 *  historical hours from the district export into whichever backend is
 *  running. Safe to click more than once — already-known people and
 *  already-imported hours rows are reported as "skipped", not duplicated. */
export function RosterImportPanel() {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<ImportRosterResult | null>(null);

  function run() {
    startTransition(async () => {
      const res = await importRosterAction();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setResult(res.data);
      const totalNew = res.data.studentsImported + res.data.staffImported + res.data.hoursImported;
      toast.success(totalNew > 0 ? "Roster imported." : "Already up to date — nothing new to import.");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Button onClick={run} disabled={pending} className="w-fit">
        <UploadCloudIcon />
        {pending ? "Importing…" : "Import real roster"}
      </Button>

      {result ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <ResultCard
            label="Students"
            imported={result.studentsImported}
            skipped={result.studentsSkipped}
          />
          <ResultCard
            label="Staff"
            imported={result.staffImported}
            skipped={result.staffSkipped}
          />
          <ResultCard
            label="Historical hours rows"
            imported={result.hoursImported}
            skipped={result.hoursSkipped}
          />
        </div>
      ) : null}
    </div>
  );
}

function ResultCard({ label, imported, skipped }: { label: string; imported: number; skipped: number }) {
  return (
    <div className="rounded-[11px] border border-border bg-card p-3 shadow-xs">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tracking-tight text-foreground">
        +{imported} <span className="text-sm font-normal text-muted-foreground">new</span>
      </p>
      {skipped > 0 ? (
        <p className="text-xs text-muted-foreground">{skipped} already on file</p>
      ) : null}
    </div>
  );
}
