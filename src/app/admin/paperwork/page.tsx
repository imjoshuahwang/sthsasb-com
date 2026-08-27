import { Wide, PageHeader } from "@/components/shell/page-header";
import { PaperworkView } from "@/components/admin/paperwork-view";
import { ops } from "@/lib/data/ops";
import { db } from "@/lib/data";

/**
 * The ASB paperwork status index.
 *
 * Today the only record that an RPO was approved — or tabled, and why — is
 * prose inside whichever meeting-minutes doc is current, plus a tracker sheet
 * whose PO-number column is empty on every row. Neither answers "where is my
 * club's money request" without a person reading a document.
 *
 * The design rule this follows: **Google stays the editor, this stays the
 * index.** Nothing here writes back to Drive. Every row links to the
 * authoritative copy, and the value added is that you can filter, count, and
 * see what's stuck.
 *
 * The one thing it does infer is the club -> activation relation: a request
 * from a club with no approved activation is a guaranteed table, so every such
 * row says so on its face instead of finding out at the meeting.
 */
export default async function AdminPaperworkPage(props: PageProps<"/admin/paperwork">) {
  const searchParams = await props.searchParams;
  const status = typeof searchParams.status === "string" ? searchParams.status : "all";
  const kind = typeof searchParams.kind === "string" ? searchParams.kind : "all";
  const blocked = searchParams.blocked === "1";
  const clubForms = await db.listClubForms();

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Paperwork"
        subtitle="RPOs, fundraisers, club activations and transfers — indexed from the tracker and the minutes."
      />
      <PaperworkView
        items={ops.listPaperwork()}
        meetings={ops.listMeetings()}
        clubForms={clubForms}
        initialStatus={status}
        initialKind={kind}
        initialBlocked={blocked}
      />
    </Wide>
  );
}
