import { db } from "@/lib/data";
import { ClubsTable } from "@/components/admin/clubs-table";

export default async function AdminClubsPage() {
  const clubs = await db.listClubForms();
  return <ClubsTable clubs={clubs} />;
}
