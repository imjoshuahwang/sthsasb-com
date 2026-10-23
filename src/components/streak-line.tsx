/** "3 weeks in a row". A skipped week reads as an invitation, never a loss. */
export function StreakLine({ weeks, pickItBackUp }: { weeks: number; pickItBackUp: boolean }) {
  if (weeks < 1) return null;
  return (
    <p>
      {weeks} {weeks === 1 ? "week" : "weeks"} in a row
      {pickItBackUp ? <span> &middot; pick it back up this week</span> : null}
    </p>
  );
}
