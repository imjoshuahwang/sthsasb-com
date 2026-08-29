import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { RosterImportPanel } from "@/components/admin/roster-import-panel";

/**
 * One-time (but safely repeatable) load of the real 26-27 ASB roster —
 * SEED_STUDENTS, SEED_STAFF, and their historical hours from the district
 * export — into whichever backend is currently running. Manually triggered
 * here only; never runs automatically, since an accidental re-run against a
 * live Supabase database on every cold start would be dangerous.
 *
 * Super-admin only, same gate as password resets: this is a bulk write over
 * 160+ real people, not day-to-day ASB work.
 */
export default async function AdminImportPage() {
  const session = await getSession();
  if (!session?.isAdmin) redirect("/admin");

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="text-base font-medium text-foreground">Import real roster</h2>
        <p className="text-sm text-muted-foreground">
          Loads the real students and staff from the district export into the app, plus their
          historical hours (tagged and dated as historical — never shown as if they just
          happened). Running this again only adds anything new; nothing already on file gets
          duplicated.
        </p>
      </div>
      <RosterImportPanel />
    </div>
  );
}
