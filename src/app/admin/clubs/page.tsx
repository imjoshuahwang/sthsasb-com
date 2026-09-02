import { db } from "@/lib/data";
import { AdminClubsTable } from "@/components/admin/clubs-table";

export default async function AdminClubsPage() {
  const clubs = await db.listClubForms();
  return <AdminClubsTable clubs={clubs} />;
}
