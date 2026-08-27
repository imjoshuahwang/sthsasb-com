"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateStudentAction } from "@/app/admin/ops-actions";
import type { Grade, OfficerRole, StudentRecord } from "@/lib/types";

const OFFICER_ROLES: OfficerRole[] = [
  "ASB President", "ASB Vice President", "ASB Secretary", "ASB Treasurer",
  "Class President", "Class Vice President", "Class Secretary", "Class Treasurer",
  "Commissioner", "Club Officer",
];

/**
 * The bit of the roster only a human knows: which period they're in, whether
 * they hold a seat, which clubs they're in, and the note you'd otherwise keep
 * in your head. Everything here is what the roster filters actually filter on,
 * so an unfilled record is a student who is invisible to "5th period officers".
 */
export function StudentProfileEditor({ record }: { record: StudentRecord }) {
  const [grade, setGrade] = useState<Grade>(record.grade);
  const [period, setPeriod] = useState<string>(record.period ? String(record.period) : "");
  const [officerRole, setOfficerRole] = useState<string>(record.officerRole ?? "");
  const [officerClass, setOfficerClass] = useState<string>(record.officerClass ? String(record.officerClass) : "");
  const [clubs, setClubs] = useState(record.clubs.join(", "));
  const [notes, setNotes] = useState(record.notes ?? "");
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const res = await updateStudentAction(record.email, {
        grade,
        period: period ? Number(period) : null,
        officerRole: officerRole || null,
        officerClass: officerClass ? Number(officerClass) : null,
        clubs: clubs.split(",").map((c) => c.trim()).filter(Boolean),
        notes: notes.trim() || null,
      });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Saved.");
    });
  }

  const selectClass = "h-9 rounded-md bg-background px-2 text-sm text-foreground ring-1 ring-input";

  return (
    <section className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border">
      <h2 className="text-sm font-medium tracking-tight text-foreground">Roster record</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-1.5">
          <Label htmlFor="sp-grade">Grade</Label>
          <select id="sp-grade" value={grade} onChange={(e) => setGrade(Number(e.target.value) as Grade)} className={selectClass}>
            {[9, 10, 11, 12].map((g) => (
              <option key={g} value={g}>{g}th</option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sp-period">Leadership period</Label>
          <select id="sp-period" value={period} onChange={(e) => setPeriod(e.target.value)} className={selectClass}>
            <option value="">Not enrolled</option>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((p) => (
              <option key={p} value={p}>Period {p}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sp-officer">Officer seat</Label>
          <select id="sp-officer" value={officerRole} onChange={(e) => setOfficerRole(e.target.value)} className={selectClass}>
            <option value="">None</option>
            {OFFICER_ROLES.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sp-class">Class year</Label>
          <Input
            id="sp-class"
            type="number"
            min={2020}
            max={2100}
            value={officerClass}
            onChange={(e) => setOfficerClass(e.target.value)}
            placeholder="2028"
          />
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="sp-clubs">Clubs</Label>
        <Input
          id="sp-clubs"
          value={clubs}
          onChange={(e) => setClubs(e.target.value)}
          placeholder="Model United Nations, Key Club"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="sp-notes">Private note</Label>
        <Textarea
          id="sp-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="Staff-only. Students never see this."
        />
      </div>
      <div>
        <Button size="sm" onClick={save} disabled={pending}>
          {pending ? "Saving…" : "Save record"}
        </Button>
      </div>
    </section>
  );
}
