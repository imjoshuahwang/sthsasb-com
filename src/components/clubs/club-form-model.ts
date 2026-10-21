import { CLUB_FORM_FIELD_NAMES, type ClubFormFields } from "@/app/(site)/clubs/club-form-schema";

export type ClubField = {
  name: ClubFormFields;
  label: string;
  required?: boolean;
  placeholder?: string;
  type?: string;
  autoComplete: string;
  inputMode?: "tel" | "email";
};

export const CLUB_FIELDS: ClubField[] = [
  { name: "clubName", label: "Club name", required: true, placeholder: "e.g. Robotics Club", autoComplete: "organization" },
  { name: "advisor1", label: "Advisor #1", required: true, placeholder: "Full name", autoComplete: "off" },
  { name: "advisor2", label: "Advisor #2", placeholder: "Full name (if any)", autoComplete: "off" },
  { name: "presidentName", label: "President name", required: true, placeholder: "Full name", autoComplete: "name" },
  { name: "presidentPhone", label: "President phone", required: true, placeholder: "(408) 555-0100", type: "tel", autoComplete: "tel", inputMode: "tel" },
  { name: "presidentEmail", label: "President email", required: true, placeholder: "name@students.esuhsd.org", type: "email", autoComplete: "email", inputMode: "email" },
  { name: "clubEmail", label: "Club email", placeholder: "optional — a shared club inbox", type: "email", autoComplete: "off", inputMode: "email" },
  { name: "socialHandle", label: "Social media handle", placeholder: "optional — @yourclub", autoComplete: "off" },
  { name: "meetingSchedule", label: "Meeting days & times", required: true, placeholder: "e.g. Every other Wednesday at lunch", autoComplete: "off" },
  { name: "meetingLocation", label: "Meeting location", required: true, placeholder: "e.g. Room 105", autoComplete: "off" },
];

export const errorId = (name: ClubFormFields) => `${name}-error`;

export function describedBy(name: ClubFormFields, error: string | undefined) {
  return error ? errorId(name) : undefined;
}

/** First invalid field in on-screen order, so focus lands at the top-most problem. */
export function firstErrorField(
  errors: Partial<Record<ClubFormFields, string>> | undefined,
): ClubFormFields | null {
  if (!errors) return null;
  return CLUB_FORM_FIELD_NAMES.find((name) => errors[name]) ?? null;
}

/** "2026-27" -> "26-27" */
export function shortSchoolYear(year: string) {
  return year.slice(2);
}
