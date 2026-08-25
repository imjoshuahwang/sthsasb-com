import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Container } from "@/components/shell/container";
import { ClubForm } from "@/components/clubs/club-form";
import { CLUB_SCHOOL_YEAR } from "@/app/clubs/club-form-schema";

export default async function ClubFormPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/clubs/form");
  }

  return (
    <Container className="flex flex-col gap-8 py-12 sm:py-16">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          File your club&apos;s information
        </h1>
        <p className="max-w-xl text-sm text-muted-foreground">
          This becomes your club&apos;s {CLUB_SCHOOL_YEAR} contact record in ASB — filed as{" "}
          {session.name} ({session.email}). It does not replace the signed paper packet.
        </p>
      </div>
      <ClubForm />
    </Container>
  );
}
