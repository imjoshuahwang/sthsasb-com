// Free text in the database, same pattern as OpportunityCategory, so Mr.
// The ASB advisor can add a bucket without a deploy — CLUB_CATEGORIES is only the
// ordering/taxonomy hint for the admin filter tabs (see clubs-table.tsx).
export const CLUB_CATEGORIES = ["Volunteer", "Academic", "Gaming", "Writing", "Diplomacy", "Other"] as const;
export type ClubCategory = (typeof CLUB_CATEGORIES)[number] | (string & {});

export interface ClubSubmission {
  id: string;
  clubName: string;
  /** Free-text taxonomy bucket — see CLUB_CATEGORIES. Not sensitive, so it's
   *  also on SafeClub for the public /clubs page (not built this wave). */
  category: string;
  advisor1: string;
  advisor2?: string | null;
  presidentName: string;
  presidentPhone: string;
  presidentEmail: string;
  clubEmail?: string | null;
  socialHandle?: string | null;
  meetingSchedule: string;
  meetingLocation: string;
  submittedBy: string;
  schoolYear: string; // "2026-27"
  createdAt: string;
  /** Set by the triage deck. "pending" until the ASB advisor approves or defers it. */
  reviewStatus: ClubReviewStatus;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
}

export type ClubReviewStatus = "pending" | "approved" | "deferred";

/** What the public /clubs page is allowed to receive. No phone, no personal
 *  email, no club email — see the privacy incident this fixes. */
export interface SafeClub {
  id: string;
  clubName: string;
  category: string;
  advisor1: string;
  advisor2?: string | null;
  presidentName: string;
  socialHandle?: string | null;
  meetingSchedule: string;
  meetingLocation: string;
  schoolYear: string;
}
