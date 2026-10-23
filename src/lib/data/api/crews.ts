import type { OpportunitySchedule, ResolvedSignup, ShiftTemplate } from "../../types";
import type { CrewInput } from "../core/crews";

export interface Crew {
  id: string;
  kind: "class" | "club";
  classYear: number | null;
  clubName: string | null;
  name: string;
  eventId: string;
  createdBy: string;
  createdAt: string;
  archivedAt: string | null;
}

/** One dated practice: the shift (opportunityId is the check-in target) and its spot. */
export interface CrewSession {
  opportunityId: string;
  startsAt: string;
  endsAt: string;
  spot: string;
}

export interface MyCrew {
  crew: Crew;
  nextPractice: CrewSession | null;
  /** Where the next practice meets; null when none is scheduled. */
  spot: string | null;
}

export interface CrewsAPI {
  createCrew(input: CrewInput & { location?: string; actor: string }): Promise<Crew>;
  listCrews(): Promise<Crew[]>;
  listCrewMembers(crewId: string): Promise<string[]>;
  /** Roster students only; re-adding is a no-op. Returns how many were new. */
  addCrewMembers(input: { crewId: string; emails: string[]; actor: string }): Promise<number>;
  /** Non-members are ignored. Returns how many were removed. */
  removeCrewMembers(input: { crewId: string; emails: string[]; actor: string }): Promise<number>;
  /** A practice is a series (the spot is template.location) plus its dated shifts. */
  createCrewPractice(input: {
    crewId: string; template: ShiftTemplate; schedule: OpportunitySchedule; actor: string;
  }): Promise<{ seriesId: string; added: number }>;
  listCrewPractices(crewId: string): Promise<CrewSession[]>;
  /** The student's crews, each with its next unfinished practice. */
  getMyCrews(studentEmail: string): Promise<MyCrew[]>;
  /** Members only. Goes through signUp + setAttendance(true); no separate hours path. */
  checkInCrewPractice(input: { opportunityId: string; studentEmail: string; actor: string }): Promise<ResolvedSignup>;
}
