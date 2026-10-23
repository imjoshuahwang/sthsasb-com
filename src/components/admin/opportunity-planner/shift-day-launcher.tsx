"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { Button } from "@/components/ui/button";

const ShiftDayDialog = dynamic(() => import("./shift-day-dialog").then((module) => module.ShiftDayDialog), { ssr: false });

export function ShiftDayButton() {
  const [open, setOpen] = useState(false);
  return <><Button size="sm" variant="outline" onClick={() => setOpen(true)}>Generate shifts</Button>{open ? <ShiftDayDialog open={open} onOpenChange={setOpen} /> : null}</>;
}
