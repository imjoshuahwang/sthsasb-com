import type { ClubSubmission } from "@/lib/types";
import { TableScroller } from "@/components/admin/table-shell";
import { cn } from "@/lib/utils";

// This is a Server Component, so it cannot import a non-component value from
// the client table shell. Keep the shared sticky-header contract literal here.
const STICKY_HEAD = "[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-muted [&_thead_th]:shadow-[inset_0_-1px_0_var(--border)]";

/**
 * A club re-files every year, and a "duplicate" filing is allowed — it's
 * treated as an update. Collapse to one row per club name (case-insensitive)
 * for the given school year, keeping the most recently submitted row.
 */
function latestPerClub(clubs: ClubSubmission[], schoolYear: string): ClubSubmission[] {
  const latest = new Map<string, ClubSubmission>();
  for (const club of clubs) {
    if (club.schoolYear !== schoolYear) continue;
    const key = club.clubName.trim().toLowerCase();
    const current = latest.get(key);
    if (!current || new Date(club.createdAt).getTime() > new Date(current.createdAt).getTime()) {
      latest.set(key, club);
    }
  }
  return [...latest.values()].sort((a, b) => a.clubName.localeCompare(b.clubName));
}

export function ClubsTable({ clubs, schoolYear }: { clubs: ClubSubmission[]; schoolYear: string }) {
  const rows = latestPerClub(clubs, schoolYear);

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
        No clubs have filed for {schoolYear} yet.
      </p>
    );
  }

  return (
    <TableScroller>
      <table className={cn("w-full min-w-[680px] border-collapse text-sm", STICKY_HEAD)}>
        <thead><tr className="text-xs text-muted-foreground"><th className="px-5 py-2 text-left font-medium">Club</th><th className="px-5 py-2 text-left font-medium">Advisor</th><th className="px-5 py-2 text-left font-medium">Student leader</th><th className="px-5 py-2 text-left font-medium">Meeting</th></tr></thead>
        <tbody>{rows.map((club) => {
        const advisors = [club.advisor1, club.advisor2].filter(Boolean).join(", ");
        return (
          <tr key={club.id} className="border-t border-border transition-colors hover:bg-muted/40"><td className="px-5 py-3 font-medium text-foreground">{club.clubName}</td><td className="px-5 py-3 text-muted-foreground">{advisors || "—"}</td><td className="px-5 py-3 text-foreground">{club.presidentName}</td><td className="px-5 py-3 text-muted-foreground">{club.meetingSchedule} · {club.meetingLocation}</td></tr>
        );
      })}</tbody>
      </table>
    </TableScroller>
  );
}
