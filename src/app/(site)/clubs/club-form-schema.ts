// Shared shapes for the club form: schema, field list, and state type. Kept
// out of actions.ts because a "use server" file may only export async
// functions — everything else (types, constants, the zod schema) lives here
// so both the server action and the client form component can import it.

import { z } from "zod";

export const CLUB_SCHOOL_YEAR = "2026-27";

const PHONE_RE = /^[0-9()+\-.\s]{7,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const clubFormSchema = z.object({
  clubName: z.string().trim().min(2, "Enter the club's full name.").max(100, "Keep the club name under 100 characters."),
  advisor1: z.string().trim().min(2, "Enter the primary advisor's name.").max(100, "Keep the name under 100 characters."),
  advisor2: z.string().trim().max(100, "Keep the name under 100 characters."),
  presidentName: z.string().trim().min(2, "Enter the president's full name.").max(100, "Keep the name under 100 characters."),
  presidentPhone: z
    .string()
    .trim()
    .min(1, "Enter a phone number.")
    .max(20, "Keep the phone number under 20 characters.")
    .regex(PHONE_RE, "Use digits, dashes, spaces, or parentheses only."),
  presidentEmail: z
    .string()
    .trim()
    .min(1, "Enter the president's email.")
    .max(254, "Keep the email under 254 characters.")
    .regex(EMAIL_RE, "Enter a valid email address."),
  clubEmail: z.string().trim().max(254, "Keep the email under 254 characters."),
  socialHandle: z.string().trim().max(100, "Keep the handle under 100 characters."),
  meetingSchedule: z.string().trim().min(2, "Enter meeting days & times.").max(200, "Keep this under 200 characters."),
  meetingLocation: z.string().trim().min(2, "Enter a meeting location.").max(100, "Keep this under 100 characters."),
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
