"use server";

// Submit handler for the /welcome mini wizard. Unlike login/actions.ts's
// `register`, the student is already authenticated — this only ever writes
// a StudentProfile for the already-signed-in session, never touches
// accounts/passwords. It DOES re-mint the session cookie once the profile
// write succeeds (see below) — the cookie's `profileComplete` flag is what
// src/proxy.ts and src/app/(site)/page.tsx trust without a DB call, so if
// this action didn't refresh it, a student who just finished the wizard
// would still carry an old "incomplete" cookie for up to 30 more days and
// get redirected straight back to /welcome forever.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/data";
import { isDataRejection } from "@/lib/data/errors";
import { getSession } from "@/lib/auth";
import { roleHomePath } from "@/lib/auth/redirect";
import { isValidStudentId } from "@/lib/students";
import { mintSessionCookie, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth/session";
import {
  CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, GRADE_LEVELS, OFFICER_ROLES,
  type GradeLevel, type OfficerRole,
} from "@/lib/types";

export type WelcomeActionState = { error: string } | undefined;

function collapseWhitespace(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

const stringField = z.string().transform((s) => s ?? "");

const profileSchema = z.object({
  studentId: stringField,
  gradeLevel: stringField,
  asbPeriod: stringField,
  officerScope: stringField,
  officerRole: stringField,
});

export async function completeStudentProfile(
  _prev: WelcomeActionState,
  formData: FormData,
): Promise<WelcomeActionState> {
  // Re-derive everything from the session rather than trusting the form —
  // the same posture as every other mutation in this app (see
  // components/student/actions.ts).
  const session = await getSession();
  if (!session) redirect("/login?next=/welcome");
  if (session.role !== "student") redirect(roleHomePath(session.role));

  const raw = profileSchema.safeParse({
    studentId: formData.get("studentId") ?? "",
    gradeLevel: formData.get("gradeLevel") ?? "",
    asbPeriod: formData.get("asbPeriod") ?? "",
    officerScope: formData.get("officerScope") ?? "",
    officerRole: formData.get("officerRole") ?? "",
  });
  if (!raw.success) return { error: "Check your info and try again." };

  const studentId = raw.data.studentId.trim();
  const gradeLevelNum = Number(raw.data.gradeLevel);
  const asbPeriod = collapseWhitespace(raw.data.asbPeriod);
  const officerScope = raw.data.officerScope.trim();
  const officerRole = raw.data.officerRole.trim();

  if (!isValidStudentId(studentId)) {
    return { error: "Student ID must be 8 digits." };
  }
  if (!GRADE_LEVELS.includes(gradeLevelNum as GradeLevel)) {
    return { error: "Select your grade level." };
  }
  if (!asbPeriod) {
    return { error: "Enter your ASB period." };
  }
  if (officerScope !== "none" && officerScope !== "class" && officerScope !== "exec_board") {
    return { error: "Check your officer selection and try again." };
  }
  if (officerScope === "none") {
    if (officerRole) return { error: "Check your officer selection and try again." };
  } else {
    const allowedRoles = officerScope === "class" ? CLASS_OFFICER_ROLES : EXEC_BOARD_ROLES;
    if (!OFFICER_ROLES.includes(officerRole as OfficerRole) || !allowedRoles.includes(officerRole as OfficerRole)) {
      return { error: "Select your officer role." };
    }
  }

  try {
    await db.setStudentProfile({
      email: session.email,
      name: session.name,
      gradeLevel: gradeLevelNum as GradeLevel,
      studentId,
      asbPeriod,
      officerScope,
      officerRole: officerScope === "none" ? null : (officerRole as OfficerRole),
      actor: session.email,
    });
  } catch (err) {
    if (isDataRejection(err)) return { error: err.message };
    throw err;
  }

  // Re-mint now that the profile actually exists, so the cookie stops
  // saying "incomplete" for the rest of its 30-day life — see the file-top
  // comment for why skipping this reintroduces an infinite /welcome loop.
  // Carry forward the generation this request actually proved. Re-reading the
  // account here could "heal" a concurrently invalidated cookie by minting it
  // with the newer generation; a failed read could also silently drop it back
  // to an unprotected v2 cookie. getSession already performed the one required
  // account read and returns the verified generation.
  const jar = await cookies();
  jar.set(
    SESSION_COOKIE,
    mintSessionCookie({
      email: session.email,
      name: session.name,
      profileComplete: true,
      sessionGeneration: session.sessionGeneration,
    }),
    sessionCookieOptions,
  );

  redirect(roleHomePath(session.role));
}
