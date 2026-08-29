import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Container } from "@/components/shell/container";
import { ClubForm } from "@/components/clubs/club-form";
import { CLUB_SCHOOL_YEAR } from "@/app/(site)/clubs/club-form-schema";

export default async function ClubFormPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/clubs/form");
  }

  return (
    <Container className="flex flex-col gap-6 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        File your club&apos;s information — {CLUB_SCHOOL_YEAR}
      </h1>
      <ClubForm />
    </Container>
  );
}
