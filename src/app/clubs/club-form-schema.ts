// Shared shapes for the club form: schema, field list, and state type. Kept
// out of actions.ts because a "use server" file may only export async
// functions — everything else (types, constants, the zod schema) lives here
// so both the server action and the client form component can import it.

import { z } from "zod";

export const CLUB_SCHOOL_YEAR = "2026-27";

const PHONE_RE = /^[0-9()+\-.\s]{7,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const clubFormSchema = z.object({
  clubName: z.string().trim().min(2, "Enter the club's full name."),
  advisor1: z.string().trim().min(2, "Enter the primary advisor's name."),
  advisor2: z.string().trim(),
  presidentName: z.string().trim().min(2, "Enter the president's full name."),
  presidentPhone: z
    .string()
    .trim()
    .min(1, "Enter a phone number.")
    .regex(PHONE_RE, "Use digits, dashes, spaces, or parentheses only."),
  presidentEmail: z
    .string()
    .trim()
    .min(1, "Enter the president's email.")
    .regex(EMAIL_RE, "Enter a valid email address."),
  clubEmail: z.string().trim(),
  socialHandle: z.string().trim(),
  meetingSchedule: z.string().trim().min(2, "Enter meeting days & times."),
  meetingLocation: z.string().trim().min(2, "Enter a meeting location."),
}).refine((data) => data.clubEmail === "" || EMAIL_RE.test(data.clubEmail), {
  message: "Enter a valid club email, or leave this blank.",
  path: ["clubEmail"],
});

export type ClubFormFields =
  | "clubName"
  | "advisor1"
  | "advisor2"
  | "presidentName"
  | "presidentPhone"
  | "presidentEmail"
  | "clubEmail"
  | "socialHandle"
  | "meetingSchedule"
  | "meetingLocation";

export type ClubFormValues = Record<ClubFormFields, string>;

export type ClubFormState = {
  status: "idle" | "error" | "duplicate";
  errors?: Partial<Record<ClubFormFields, string>>;
  values?: ClubFormValues;
  duplicateClubName?: string;
};

export const initialClubFormState: ClubFormState = { status: "idle" };

export const CLUB_FORM_FIELD_NAMES: ClubFormFields[] = [
  "clubName", "advisor1", "advisor2", "presidentName", "presidentPhone",
  "presidentEmail", "clubEmail", "socialHandle", "meetingSchedule", "meetingLocation",
];

export function readClubFormValues(formData: FormData): ClubFormValues {
  const out = {} as ClubFormValues;
  for (const field of CLUB_FORM_FIELD_NAMES) {
    out[field] = String(formData.get(field) ?? "");
  }
  return out;
}
