import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/shell/container";
import { ClubsTable } from "@/components/clubs/clubs-table";
import { db } from "@/lib/data";
import { CLUB_SCHOOL_YEAR } from "@/app/clubs/club-form-schema";

// The mock DB is in-process state that changes at request time — always
// re-render so a just-submitted club shows up immediately.
export const dynamic = "force-dynamic";

const PAPER_PACKET = [
  "Club Charter Application",
  "Club Information Form",
  "Budget Plan",
  "Club Constitution",
  "Memorandum",
];

export default async function ClubsPage() {
  const clubs = await db.listClubForms();

  return (
    <Container className="flex flex-col gap-6 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Club information — {CLUB_SCHOOL_YEAR}
      </h1>

      {/* District audit rules require the signed paper packet regardless of
          what gets filed here — that fact stays, the paragraph around it
          doesn't. */}
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/60 p-4">
        <p className="text-sm font-medium text-foreground">
          Signed paper packet still required — Room 803
        </p>
        <ul className="list-disc pl-5 text-sm text-muted-foreground">
          {PAPER_PACKET.map((doc) => (
            <li key={doc}>{doc}</li>
          ))}
        </ul>
      </div>

      <div>
        <Button size="lg" nativeButton={false} render={<Link href="/clubs/form" />}>
          File your club&apos;s information
        </Button>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Filed</h2>
        <ClubsTable clubs={clubs} schoolYear={CLUB_SCHOOL_YEAR} />
      </div>
    </Container>
  );
}
