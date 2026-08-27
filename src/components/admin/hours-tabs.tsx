"use client";

import { useState } from "react";
import { HoursSheet, type StudentHoursRow } from "@/components/admin/hours-sheet";
import { StaffHoursSheet, type StaffHoursRow } from "@/components/admin/staff-hours-sheet";
import { cn } from "@/lib/utils";

export function HoursTabs({
  students,
  staff,
  initialTab,
}: {
  students: StudentHoursRow[];
  staff: StaffHoursRow[];
  initialTab: "students" | "staff";
}) {
  const [tab, setTab] = useState<"students" | "staff">(initialTab);
  const studentTotal = students.reduce((sum, s) => sum + s.total, 0);
  const staffTotal = staff.reduce((sum, s) => sum + s.total, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-0.5 self-start rounded-lg bg-muted p-0.5">
        <button
          type="button"
          aria-pressed={tab === "students"}
          onClick={() => setTab("students")}
          className={cn(
            "rounded-md px-3 py-1 text-xs font-medium transition-colors",
            tab === "students" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          Students <span className="ml-1.5 font-mono tabular-nums opacity-60">{students.length} · {studentTotal}h</span>
        </button>
        <button
          type="button"
          aria-pressed={tab === "staff"}
          onClick={() => setTab("staff")}
          className={cn(
            "rounded-md px-3 py-1 text-xs font-medium transition-colors",
            tab === "staff" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          Staff <span className="ml-1.5 font-mono tabular-nums opacity-60">{staff.length} · {staffTotal}h</span>
        </button>
      </div>

      {tab === "students" ? <HoursSheet students={students} /> : <StaffHoursSheet staff={staff} />}
    </div>
  );
}
