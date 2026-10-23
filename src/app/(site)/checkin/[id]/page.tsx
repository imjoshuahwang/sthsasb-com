import { Container } from "@/components/shell/container";
import { db } from "@/lib/data";
import { CheckinButton } from "./checkin-button";

export default async function CheckinPage(props: PageProps<"/checkin/[id]">) {
  const { id } = await props.params;
  const raw = (await props.searchParams).t;
  const token = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  const opp = await db.getOpportunity(id);

  return (
    <Container className="max-w-md pt-10">
      <h1 className="text-3xl font-light leading-tight tracking-tight text-foreground">{opp?.title ?? "Check in"}</h1>
      <div className="mt-8">
        {opp ? <CheckinButton opportunityId={id} token={token} /> : <p role="alert">We could not find that shift.</p>}
      </div>
    </Container>
  );
}
