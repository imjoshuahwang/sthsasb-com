"use server";

// Server Actions for the /clubs feature. A "use server" file may only export
// async functions, so types/constants/schema live in ./club-form-schema.
// Every action re-checks the session itself (never trusts that the calling
// page gated correctly) per the Next.js data-security guidance: render-time
// gating is not a security boundary.

import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { revalidatePublicClubs } from "@/lib/data/public-cache";
import {
  clubFormSchema,
  readClubFormValues,
  CLUB_SCHOOL_YEAR,
  type ClubFormFields,
  type ClubFormState,
} from "@/app/(site)/clubs/club-form-schema";

export async function submitClubForm(
  _prevState: ClubFormState,
  formData: FormData,
): Promise<ClubFormState> {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/clubs/form");
  }

  const raw = readClubFormValues(formData);
  const confirmUpdate = formData.get("confirmUpdate") === "true";

  const parsed = clubFormSchema.safeParse(raw);
  if (!parsed.success) {
    const errors: Partial<Record<ClubFormFields, string>> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0] as ClubFormFields | undefined;
      if (key && !errors[key]) errors[key] = issue.message;
    }
    return { status: "error", errors, values: raw };
  }

  const existing = await db.listClubForms();
  const isDuplicate = existing.some(
    (c) =>
      c.schoolYear === CLUB_SCHOOL_YEAR &&
      c.clubName.trim().toLowerCase() === parsed.data.clubName.trim().toLowerCase(),
  );

  if (isDuplicate && !confirmUpdate) {
    return { status: "duplicate", values: raw, duplicateClubName: parsed.data.clubName };
  }

  try {
    await db.submitClubForm({
      clubName: parsed.data.clubName,
      // The public /clubs/form doesn't collect a category yet (that lane's
      // form/UI is out of scope for this wave — see clubs-table.tsx admin
      // work this ships alongside). Default bucket; a staffer can reclassify
      // from the admin table's category tabs once that's built.
      category: "Other",
      advisor1: parsed.data.advisor1,
      advisor2: parsed.data.advisor2 || null,
      presidentName: parsed.data.presidentName,
      presidentPhone: parsed.data.presidentPhone,
      presidentEmail: parsed.data.presidentEmail,
      clubEmail: parsed.data.clubEmail || null,
      socialHandle: parsed.data.socialHandle || null,
      meetingSchedule: parsed.data.meetingSchedule,
      meetingLocation: parsed.data.meetingLocation,
      submittedBy: session.email,
      schoolYear: CLUB_SCHOOL_YEAR,
    });
  } catch {
    // The read-then-check above is a fast-path UX nicety, not the real
    // guard — db.submitClubForm's own uniqueness check (mock.ts) / the
    // school_year + lower(club_name) constraint (supabase.ts, migration
    // 0006) is what actually stops two concurrent submissions of the same
    // new club from both succeeding. If this one lost that race, surface it
    // the same way the pre-write duplicate check does, instead of crashing.
    return { status: "duplicate", values: raw, duplicateClubName: parsed.data.clubName };
  }

  revalidatePublicClubs();
  redirect("/clubs/form/success");
}
