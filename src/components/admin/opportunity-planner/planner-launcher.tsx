"use client";

// The button, and nothing else, in the first paint. The planner itself (the
// DayPicker calendar plus three step forms) only leaves the server once
// someone actually asks for it — see src/components/shell/sidebar.tsx for the
// same next/dynamic pattern applied to motion/react.

import dynamic from "next/dynamic";
import { useState } from "react";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

const PlannerDialog = dynamic(
  () => import("./planner-dialog").then((m) => m.PlannerDialog),
  { ssr: false },
);

export function NewEventButton({ label = "New event" }: { label?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <PlusIcon />
        {label}
      </Button>
      {/* Mounted only after the first click, so the chunk is fetched then too. */}
      {open ? <PlannerDialog open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
