import type { MyTable } from "@/lib/data/api/tables";

export interface MyTableView {
  name: string;
  members: string;
  ltaDone: boolean;
  ltaLabel: "Done" | "Not yet";
}

/** View model for the student's table cards; null (render nothing) when they have no table. */
export function myTableView(table: MyTable | null): MyTableView | null {
  if (!table) return null;
  return {
    name: table.name,
    members: table.memberNames.join(", "),
    ltaDone: table.doneThisWeek,
    ltaLabel: table.doneThisWeek ? "Done" : "Not yet",
  };
}

const nextFmt = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** "Tue, Oct 27" for the member's next LTA lunch, or null when none is scheduled. */
export function nextLtaLabel(slot: { date: string } | null): string | null {
  return slot ? nextFmt.format(new Date(`${slot.date}T00:00:00Z`)) : null;
}
