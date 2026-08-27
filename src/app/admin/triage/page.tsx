import { db } from "@/lib/data";
import { TriageDeck } from "@/components/admin/triage-deck";

export const dynamic = "force-dynamic";

export default async function AdminTriagePage() {
  const cards = await db.listTriageCards();
  return (
    <div className="mx-auto w-full max-w-xl">
      <TriageDeck initialCards={cards} />
    </div>
  );
}
