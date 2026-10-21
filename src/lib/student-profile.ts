// Pure student-profile checks, shared by the server (login/auth-helpers.ts)
// and the client wizards. No next/headers or db imports: keep it client-safe.
import {
  CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, GRADE_LEVELS, OFFICER_ROLES,
  type GradeLevel, type OfficerRole, type OfficerScope,
} from "@/lib/types";

function collapseWhitespace(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

export type StudentProfileInput = {
  gradeLevel: GradeLevel; studentId: string; asbPeriod: string;
  officerScope: OfficerScope; officerRole: OfficerRole | null;
};

/** Validates the wizard's student fields. Returns the profile or an error message. */
export function parseStudentProfile(
  d: { studentId: string; gradeLevel: string; asbPeriod: string; officerScope: string; officerRole: string },
): { profile: StudentProfileInput } | { error: string } {
  const studentId = d.studentId.trim();
  const gradeLevelNum = Number(d.gradeLevel);
  const asbPeriod = collapseWhitespace(d.asbPeriod);
  const officerScope = d.officerScope.trim();
  const officerRole = d.officerRole.trim();

  if (!/^\d{8}$/.test(studentId)) {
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

  const profile: StudentProfileInput = {
    gradeLevel: gradeLevelNum as GradeLevel,
    studentId,
    asbPeriod,
    officerScope,
    officerRole: officerScope === "none" ? null : (officerRole as OfficerRole),
  };
  return { profile };
}
