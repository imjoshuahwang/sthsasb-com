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
    <Container className="flex flex-col gap-10 py-12 sm:py-16">
      <div className="flex flex-col gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Club information — {CLUB_SCHOOL_YEAR}
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground sm:text-base">
          Every club re-files every year. This form is ASB&apos;s contact record for your
          club — who to reach, when you meet, and where — and takes about two minutes.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/60 p-5">
        <p className="text-sm text-foreground">
          <span className="font-semibold">Paper still required:</span> the district
          requires signed hard copies of the full club packet for financial and audit
          records. Filing this form does not replace them.
        </p>
        <p className="text-sm text-muted-foreground">
          Bring these five documents, signed, to Mr. Pham in Room 803:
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

      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-foreground">
          Filed so far for {CLUB_SCHOOL_YEAR}
        </h2>
        <ClubsTable clubs={clubs} schoolYear={CLUB_SCHOOL_YEAR} />
      </div>
    </Container>
  );
}
