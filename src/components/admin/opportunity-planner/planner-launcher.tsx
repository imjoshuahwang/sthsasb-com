"use client";

// The button, and nothing else, in the first paint. The planner itself (the
// DayPicker calendar plus three step forms) only leaves the server once
// someone actually asks for it — see src/components/shell/sidebar.tsx for the
// same next/dynamic pattern applied to motion/react.

import dynamic from "next/dynamic";
import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DayType } from "@/lib/data/core/school-calendar";
import { readPlannerDraftRecovery, type PlannerDraftRecovery } from "./planner-draft-storage";

const PlannerDialog = dynamic(
  () => import("./planner-dialog").then((m) => m.PlannerDialog),
  { ssr: false },
);

export function NewEventButton({ label = "New event", dayTypes }: { label?: string; dayTypes?: Record<string, DayType> }) {
  const [open, setOpen] = useState(false);
  const [recovery, setRecovery] = useState<PlannerDraftRecovery | null>(null);

  function openPlanner() {
    // This event only runs in the browser, so SSR never touches localStorage.
    setRecovery(readPlannerDraftRecovery(window.localStorage));
    setOpen(true);
  }

  return (
    <>
      <Button size="sm" onClick={openPlanner}>
        <PlusIcon />
        {label}
      </Button>
      {/* Mounted only after the first click, so the chunk is fetched then too. */}
      {open ? <PlannerDialog open={open} onOpenChange={setOpen} recovery={recovery} dayTypes={dayTypes} /> : null}
    </>
  );
}
