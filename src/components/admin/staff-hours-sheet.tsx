"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { Minus, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { EmptyState } from "@/components/shell/empty-state";
import { todayStamp } from "@/components/admin/csv";
import { addStaffHoursAction } from "@/app/admin/ops-actions";

export interface StaffHoursRow {
  email: string;
  name: string;
  department: string;
  total: number;
  entries: { id: string; hours: number; note: string; createdAt: string }[];
}

/**
 * Staff hours: a flat count with a note, and nothing else.
 *
 * No goal bar, no leaderboard, no semester scoping — an adult chaperoning a
 * football game isn't working toward a graduation requirement, and giving
 * their record the student shape would put a teacher on a student ranking.
 * What Mr. Pham actually needs from this is a defensible answer to "how many
 * hours did staff put in" when the district asks.
 */
export function StaffHoursSheet({ staff }: { staff: StaffHoursRow[] }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [hours, setHours] = useState(1);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const res = await addStaffHoursAction(email, name, hours, note);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(`${hours}h logged for ${name}.`);
      setName(""); setEmail(""); setHours(1); setNote("");
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border">
        <p className="text-sm font-medium tracking-tight text-foreground">Log staff hours</p>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Bryan Phipps" className="h-8 w-44" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">District email</span>
            <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="phippsb@esuhsd.org" className="h-8 w-56" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Hours</span>
            <div className="flex h-8 items-center gap-0.5 rounded-lg ring-1 ring-border">
              <button
                type="button"
                aria-label="Fewer hours"
                onClick={() => setHours((h) => Math.max(1, h - 1))}
                className="flex size-7 items-center justify-center rounded-l-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Minus className="size-3.5" />
              </button>
              <span className="w-9 text-center font-mono text-sm tabular-nums text-foreground">{hours}</span>
              <button
                type="button"
                aria-label="More hours"
                onClick={() => setHours((h) => Math.min(24, h + 1))}
                className="flex size-7 items-center justify-center rounded-r-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
          </label>
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">What for</span>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Home opener sideline supervision" className="h-8" />
          </label>
          <Button size="sm" onClick={submit} disabled={pending}>
            {pending ? "Saving…" : "Log hours"}
          </Button>
        </div>
      </div>

      {staff.length === 0 ? (
        <EmptyState title="No staff hours logged yet." hint="Chaperones, advisors and coaches — anyone who worked an ASB event." />
      ) : (
        <>
          <div className="flex justify-end">
            <ExportCsvButton
              rows={staff.map((s) => ({ name: s.name, email: s.email, department: s.department, totalHours: s.total }))}
              filename={`asb-staff-hours-${todayStamp()}.csv`}
            />
          </div>
          <div className="overflow-hidden rounded-xl ring-1 ring-border">
            {staff.map((s) => (
              <div key={s.email} className="border-b border-border px-3 py-2.5 last:border-b-0">
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{s.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {s.department} · <span className="font-mono">{s.email}</span>
                    </span>
                  </span>
                  <span className="shrink-0 rounded-full bg-foreground/[0.06] px-2 py-0.5 font-mono text-xs tabular-nums text-foreground">
                    {s.total}h
                  </span>
                </div>
                {s.entries.length > 0 && (
                  <ul className="mt-1.5 flex flex-col gap-0.5 pl-0.5">
                    {s.entries.map((e) => (
                      <li key={e.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="w-8 shrink-0 text-right font-mono tabular-nums">{e.hours}h</span>
                        <span className="min-w-0 flex-1 truncate">{e.note || "—"}</span>
                        <span className="shrink-0 font-mono text-[11px]">{format(new Date(e.createdAt), "MMM d")}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
