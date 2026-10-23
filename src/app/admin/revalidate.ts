import { revalidatePath } from "next/cache";
import {
  revalidateAdminAudit, revalidateAdminReads, revalidateAdminRoster,
} from "@/lib/data/admin-cache";
import { revalidatePublicLeaderboard } from "@/lib/data/public-cache";

const ALL_ADMIN_PATHS = [
  "/",
  "/admin",
  "/admin/opportunities",
  "/admin/calendar",
  "/admin/crews",
  "/admin/triage",
  "/admin/signups",
  "/admin/hours",
  "/admin/clubs",
  "/admin/tables",
  "/admin/audit",
  "/admin/students",
  "/admin/settings",
];

export type RevalidateArea = "admin" | "hours" | "students" | "signups";

/**
 * The one way an admin action refreshes pages. Every admin surface reads the
 * same rows, so "admin" sweeps them all (paths and cached reads); the narrower
 * areas cover actions that only touch hours, one student, or signups.
 * Public-side caches (opportunities, announcements) stay with the action.
 */
export function revalidateFor(area: RevalidateArea, opts: { email?: string } = {}) {
  switch (area) {
    case "admin":
      for (const path of ALL_ADMIN_PATHS) revalidatePath(path);
      // Same sweep at the tag level — the cached admin reads in
      // src/lib/data/admin-cache.ts are not covered by revalidatePath.
      revalidateAdminReads();
      return;
    case "hours":
      revalidatePath("/admin/hours");
      revalidatePath("/admin/audit");
      revalidateAdminRoster();
      revalidateAdminAudit();
      revalidatePublicLeaderboard();
      return;
    case "students":
      revalidatePath("/");
      revalidatePath("/admin/students");
      if (opts.email) revalidatePath(`/admin/students/${encodeURIComponent(opts.email)}`);
      revalidatePath("/admin/audit");
      revalidateAdminReads();
      revalidatePublicLeaderboard();
      return;
    case "signups":
      for (const path of ["/", "/admin/signups", "/admin/hours", "/admin/students", "/admin/audit"]) {
        revalidatePath(path);
      }
      revalidateAdminReads();
      return;
  }
}
