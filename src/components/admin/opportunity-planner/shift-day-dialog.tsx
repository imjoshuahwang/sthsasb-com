"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { createShiftDayAction } from "@/app/admin/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { generateShiftDay, type ShiftDayInput } from "@/lib/data/core/shift-day";
import { schoolDateOf } from "@/lib/opportunities/schedule";
import { DEFAULT_OPPORTUNITY_COLOR } from "@/components/admin/opportunity-colors";
import { CATEGORIES } from "@/lib/types";

export function ShiftDayDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [name, setName] = useState("");
  const [location, setLocation] = useState("Room 803");
  const [description, setDescription] = useState("");
  const [eligibleGrades, setEligibleGrades] = useState<number[]>([]);
  const [day, setDay] = useState<ShiftDayInput>({ date: schoolDateOf(new Date()), start: "10:00", end: "14:00", slotMinutes: 30, capacity: 4, remainder: "drop" });
  const [pending, startTransition] = useTransition();
  const preview = useMemo(() => {
    try { return { slots: generateShiftDay(day), error: null }; }
    catch (error) { return { slots: [], error: error instanceof Error ? error.message : "Invalid time range." }; }
  }, [day]);
  const patch = (part: Partial<ShiftDayInput>) => setDay((previous) => ({ ...previous, ...part }));

  function save(status: "draft" | "open") {
    if (!name.trim() || !location.trim() || preview.error) return;
    startTransition(async () => {
      const result = await createShiftDayAction({
        event: { name, welcomeMessage: "", category: CATEGORIES[0], defaultLocation: location, color: DEFAULT_OPPORTUNITY_COLOR, requiresSlip: false },
        template: { title: name, description, location, startTime: day.start, durationMinutes: day.slotMinutes, capacity: day.capacity, hoursValue: day.slotMinutes / 60, bonusHours: 0 },
        day, status, eligibleGrades: eligibleGrades.length ? eligibleGrades : undefined,
      });
      if (!result.ok) { toast.error(result.error); return; }
      const sameSlots = result.data.shiftCount === preview.slots.length
        && result.data.dates.every((date, index) => date === preview.slots[index]?.startsAt);
      if (sameSlots) toast.success(`${result.data.shiftCount} shifts saved.`);
      else toast.error("Saved shifts differ from the preview. Check the event before signups begin.");
      onOpenChange(false);
    });
  }

  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="flex max-h-[88vh] w-full flex-col overflow-hidden p-4 sm:max-w-2xl">
      <DialogHeader><DialogTitle>Generate shifts</DialogTitle></DialogHeader>
      <div className="grid min-h-0 gap-3 overflow-y-auto pr-1">
        <div className="grid gap-1"><Label htmlFor="day-name">Event name</Label><Input id="day-name" autoFocus value={name} onChange={(event) => setName(event.target.value)} /></div>
        <div className="grid gap-1"><Label htmlFor="day-location">Location</Label><Input id="day-location" value={location} onChange={(event) => setLocation(event.target.value)} /></div>
        <div className="grid gap-1"><Label htmlFor="day-description">Shift description</Label><Textarea id="day-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={2} /></div>
        <fieldset className="grid gap-1"><legend className="text-sm font-medium">Eligible grades (leave blank for all)</legend><div className="flex gap-4">{[9, 10, 11, 12].map((grade) => <label key={grade} className="flex items-center gap-1 text-sm"><input type="checkbox" checked={eligibleGrades.includes(grade)} onChange={(event) => setEligibleGrades((previous) => event.target.checked ? [...previous, grade].sort() : previous.filter((value) => value !== grade))} />{grade}</label>)}</div></fieldset>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1"><Label htmlFor="day-date">Date</Label><Input id="day-date" type="date" value={day.date} onChange={(event) => patch({ date: event.target.value })} /></div>
          <div className="grid gap-1"><Label htmlFor="day-start">Start</Label><Input id="day-start" type="time" value={day.start} onChange={(event) => patch({ start: event.target.value })} /></div>
          <div className="grid gap-1"><Label htmlFor="day-end">End</Label><Input id="day-end" type="time" value={day.end} onChange={(event) => patch({ end: event.target.value })} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="grid gap-1"><Label htmlFor="day-length">Slot length (minutes)</Label><Input id="day-length" type="number" min={1} max={1439} value={Number.isFinite(day.slotMinutes) ? day.slotMinutes : ""} onChange={(event) => patch({ slotMinutes: event.target.value === "" ? NaN : Number(event.target.value) })} /></div>
          <div className="grid gap-1"><Label htmlFor="day-capacity">Spots per shift</Label><Input id="day-capacity" type="number" min={1} value={Number.isFinite(day.capacity) ? day.capacity : ""} onChange={(event) => patch({ capacity: event.target.value === "" ? NaN : Number(event.target.value) })} /></div>
          <div className="grid gap-1"><Label htmlFor="day-remainder">Last short slot</Label><select id="day-remainder" className="h-8 rounded-lg border border-input bg-background px-2.5 text-sm text-foreground" value={day.remainder} onChange={(event) => patch({ remainder: event.target.value as ShiftDayInput["remainder"] })}><option value="drop">Drop it</option><option value="shorten">Shorten it</option></select></div>
        </div>
        {preview.error ? <p role="alert" className="text-sm text-destructive">{preview.error}</p> : <>
          <p aria-live="polite" className="text-sm font-medium">{preview.slots.length} shifts · {preview.slots.length * day.capacity} person-slots</p>
          <div className="max-h-56 overflow-y-auto rounded-lg border border-border">
            <table className="w-full text-left text-sm"><thead className="sticky top-0 bg-background"><tr><th scope="col" className="px-3 py-2">Start</th><th scope="col" className="px-3 py-2">End</th><th scope="col" className="px-3 py-2">Spots</th></tr></thead><tbody className="divide-y divide-border">{preview.slots.map((slot) => <tr key={slot.startTime}><td className="px-3 py-1.5">{slot.startTime}</td><td className="px-3 py-1.5">{slot.endTime}</td><td className="px-3 py-1.5">{slot.capacity}</td></tr>)}</tbody></table>
          </div>
        </>}
      </div>
      <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="outline" disabled={pending || !name.trim() || !location.trim() || !!preview.error} onClick={() => save("draft")}>Save draft</Button><Button loading={pending} disabled={!name.trim() || !location.trim() || !!preview.error} onClick={() => save("open")}>Publish shifts</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
