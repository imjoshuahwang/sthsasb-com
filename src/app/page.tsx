import Link from "next/link";
import { Wide, PageHeader } from "@/components/shell/page-header";
import { OpportunityBoard } from "@/components/cards/opportunity-board";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import type { ResolvedSignup } from "@/lib/types";

export default async function Home() {
  const [opportunities, session] = await Promise.all([db.listOpportunities(), getSession()]);

  // Only the signed-in student's own signups — never another student's.
  const mySignups = session ? await db.listSignupsForStudent(session.email) : [];
  const byOpportunity: Record<string, ResolvedSignup> = {};
  for (const s of mySignups) byOpportunity[s.opportunityId] = s;

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Opportunities"
        subtitle="Sign up for ASB volunteer shifts and events. Hours land after an adult confirms you were there."
        actions={
          session?.isStaff ? (
            <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/admin/opportunities" />}>
              Manage
            </Button>
          ) : null
        }
      />
      <OpportunityBoard
        opportunities={opportunities}
        mySignupIds={mySignups.map((s) => s.opportunityId)}
        mySignups={byOpportunity}
        hasSession={!!session}
      />
    </Wide>
  );
}
