import type { ClubSubmission } from "@/lib/types";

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
    <div className="overflow-hidden rounded-xl border border-border">
      {rows.map((club, i) => {
        const advisors = [club.advisor1, club.advisor2].filter(Boolean).join(", ");
        return (
          <div
            key={club.id}
            className={
              "flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6" +
              (i !== rows.length - 1 ? " border-b border-border" : "")
            }
          >
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium text-foreground">{club.clubName}</span>
              <span className="text-xs text-muted-foreground">Advised by {advisors}</span>
            </div>
            <div className="flex flex-col gap-0.5 sm:items-end sm:text-right">
              <span className="text-sm text-foreground">{club.presidentName}</span>
              <span className="text-xs text-muted-foreground">
                {club.meetingSchedule} · {club.meetingLocation}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
