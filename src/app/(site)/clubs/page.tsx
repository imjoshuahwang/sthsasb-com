import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/shell/container";
import { PublicClubsTable } from "@/components/clubs/clubs-table";
import { getCachedPublicClubs } from "@/lib/data/public-cache";
import { CLUB_SCHOOL_YEAR } from "@/app/(site)/clubs/club-form-schema";
import { DAISY_CLUB_PACKET_URL, daisyRpoUrl } from "@/lib/daisy";

const PAPER_PACKET = [
  "Club Charter Application",
  "Club Information Form",
  "Budget Plan",
  "Club Constitution",
  "Memorandum",
];

export default async function ClubsPage() {
  const clubs = await getCachedPublicClubs();

  return (
    <Container className="flex flex-col gap-6 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Club Information 26-27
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
        <p className="text-sm text-muted-foreground">
          Build the packet on Daisy:{" "}
          <a href={DAISY_CLUB_PACKET_URL} className="text-foreground underline underline-offset-2 hover:no-underline">
            club packet checklist
          </a>
          . Need a purchase order?{" "}
          <a href={daisyRpoUrl()} className="text-foreground underline underline-offset-2 hover:no-underline">
            Build an RPO on Daisy
          </a>
          .
        </p>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Filed</h2>
        <PublicClubsTable clubs={clubs} schoolYear={CLUB_SCHOOL_YEAR} />
      </div>

      <div>
        <Button size="sm" nativeButton={false} render={<Link href="/clubs/form" />}>
          File your club&apos;s information
        </Button>
      </div>
    </Container>
  );
}
