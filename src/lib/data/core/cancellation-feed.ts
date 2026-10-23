import type { CancellationFeedRow } from "../api/admin";

export const cancellationSeenKey = (email: string) => `cancel_seen:${email.trim().toLowerCase()}`;

export type CancellationEvent = { id: string; at: string; entityId: string };
export type CancellationSignup = { id: string; studentEmail: string; studentName: string; opportunityId: string };
export type CancellationShift = { id: string; title: string; startsAt: string; capacity: number; confirmedCount: number };

export function cancellationRows(
  events: CancellationEvent[], signups: CancellationSignup[], shifts: CancellationShift[],
  rosterNames: Map<string, string>, seenAt: string | null, now: Date,
): CancellationFeedRow[] {
  const signupById = new Map(signups.map((s) => [s.id, s]));
  const shiftById = new Map(shifts.map((s) => [s.id, s]));
  const cutoff = now.getTime() - 30 * 86_400_000;
  return events.filter((e) => Date.parse(e.at) >= cutoff && Date.parse(e.at) <= now.getTime())
    .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)).slice(0, 50)
    .flatMap((event) => {
      const signup = signupById.get(event.entityId);
      const shift = signup && shiftById.get(signup.opportunityId);
      if (!signup || !shift) return [];
      const hoursBeforeStart = Date.parse(shift.startsAt) - Date.parse(event.at);
      const vacantSeats = shift.capacity - shift.confirmedCount;
      return [{
        id: event.id, at: event.at, studentName: rosterNames.get(signup.studentEmail.toLowerCase()) ?? signup.studentName,
        shiftTitle: shift.title, shiftId: shift.id, startsAt: shift.startsAt,
        hasOpenSeat: vacantSeats === 1,
        hasShortCrew: vacantSeats >= 2,
        isLate: hoursBeforeStart >= 0 && hoursBeforeStart <= 86_400_000,
        isNew: !seenAt || event.at > seenAt,
      }];
    });
}
