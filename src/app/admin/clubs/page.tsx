import { Wide, PageHeader } from "@/components/shell/page-header";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { buildClubStandings, requestsAtRisk } from "@/lib/clubs";
import { StatTile } from "@/components/shell/stat-tile";
import { ClubStandings } from "@/components/admin/club-standings";
import { ClubsTable } from "@/components/admin/clubs-table";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/**
 * Clubs, in two halves.
 *
 * The top half is the relation that didn't exist before: club -> activation ->
 * money. An RPO from a club with no approved activation is a guaranteed table,
 * and until now the only thing standing between a club and a wasted month was
 * somebody remembering at the meeting.
 *
 * The bottom half is the club info forms, unchanged — the tracking, not the
 * paperwork. A paper packet is still required.
 */
export default async function AdminClubsPage() {
  const clubForms = await db.listClubForms();
  const standings = buildClubStandings(ops.listPaperwork(), clubForms);

  const clubsOnly = standings.filter((s) => s.kind === "club");
  const activated = clubsOnly.filter((s) => s.activation === "approved");
  const atRisk = requestsAtRisk(standings);
  const atRiskAmount = atRisk.reduce((sum, r) => sum + (r.item.amount ?? 0), 0);

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Clubs"
        subtitle="Which clubs are cleared to spend, and which ones will be tabled the next time they ask."
      />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Clubs" value={clubsOnly.length} sub="named by a form or a request" />
        <StatTile label="Activated" value={activated.length} sub={`of ${clubsOnly.length} clubs`} tone="good" />
        <StatTile
          label="Will be tabled"
          value={atRisk.length}
          sub="pending requests, no activation"
          href="/admin/paperwork?blocked=1"
          tone={atRisk.length ? "warn" : "good"}
        />
        <StatTile
          label="Money on hold"
          value={money.format(atRiskAmount)}
          sub="inside those requests"
          tone={atRiskAmount ? "warn" : "good"}
        />
      </section>

      <p className="rounded-xl bg-[#fffbeb] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400e] ring-1 ring-[#fde68a]">
        <span className="font-medium">Read this the right way:</span> &ldquo;Not in the index&rdquo; means no
        approved activation appears in the meetings transcribed here — it is not proof the club never filed
        one. Treat it as the list to check before the meeting, not as a verdict.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
          Activation standing
        </h2>
        <ClubStandings standings={standings} />
      </section>

      <section className="flex flex-col gap-2">
        <ClubsTable clubs={clubForms} />
      </section>
    </Wide>
  );
}
