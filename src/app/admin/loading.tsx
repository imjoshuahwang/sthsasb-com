import { AdminPageSkeleton } from "@/components/admin/admin-page-skeleton";

/**
 * Navigation skeleton for /admin (the dashboard) and, as the segment's default
 * boundary, for any nested admin route that hasn't got its own loading.tsx.
 *
 * Shaped like the dashboard — title bar, metric row, 3-up panel grid — because
 * that's the page this boundary is hit on most and a generic stack of bars read
 * as "something is broken" rather than "this is about to be the dashboard".
 * The pages navigated to most from here (students, hours, triage) each define
 * their own loading.tsx and never see this one.
 */
export default function AdminLoading() {
  return <AdminPageSkeleton />;
}
