import { revalidatePath } from "next/cache";
import { revalidateAdminReads } from "@/lib/data/admin-cache";

/** Every admin surface reads the same rows, so they all refresh together. */
export function revalidateAdmin() {
  for (const path of [
    "/",
    "/admin",
    "/admin/opportunities",
    "/admin/calendar",
    "/admin/triage",
    "/admin/signups",
    "/admin/hours",
    "/admin/clubs",
    "/admin/audit",
    "/admin/students",
    "/admin/settings",
  ]) {
    revalidatePath(path);
  }
  // Same sweep at the tag level — the cached admin reads in
  // src/lib/data/admin-cache.ts are not covered by revalidatePath.
  revalidateAdminReads();
}
