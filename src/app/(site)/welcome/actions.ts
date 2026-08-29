"use server";

// Submit handler for the /welcome mini wizard. Unlike login/actions.ts's
// `register`, the student is already authenticated — this only ever writes
// a StudentProfile for the already-signed-in session, never touches
// accounts/passwords, and never mints a new session cookie.

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { roleHomePath } from "@/lib/auth/redirect";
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

  if (!studentId) {
    return { error: "Enter your student ID." };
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

  redirect(roleHomePath(session.role));
}
