import type { SafeClub } from "@/lib/types";

export function PublicClubsTable({ clubs, schoolYear }: { clubs: SafeClub[]; schoolYear: string }) {
  // db.listClubsPublic() already returns the privacy-safe projection (no
  // phone, no personal or club email — see src/lib/types.ts SafeClub); this
  // component only filters to the school year it's rendering and sorts.
  const rows = clubs
    .filter((club) => club.schoolYear === schoolYear)
    .sort((a, b) => a.clubName.localeCompare(b.clubName));

  if (rows.length === 0) {
    return (
      <p className="border-y border-border py-6 text-sm text-muted-foreground">
        No clubs have filed for {schoolYear} yet.
      </p>
    );
  }

  return (
    <div className="border-t border-border">
      {rows.map((club) => {
        const advisors = [club.advisor1, club.advisor2].filter(Boolean).join(", ");
        return (
          <div
            key={club.id}
            className={
              "flex flex-col gap-2 border-b border-border py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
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
