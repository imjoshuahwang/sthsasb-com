import { notFound } from "next/navigation";
import { format } from "date-fns";
import { QRCodeSVG } from "qrcode.react";
import { db } from "@/lib/data";
import { PosterPrintButton } from "@/components/admin/poster-print-button";

/** A paper-first version of a shift: every detail and one QR to its signup page. */
export default async function OpportunityPosterPage(props: PageProps<"/admin/opportunities/[id]/poster">) {
  const { id } = await props.params;
  const opportunity = await db.getOpportunity(id);
  if (!opportunity) notFound();

  const base = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3204").replace(/\/$/, "");
  const signupUrl = `${base}/o/${opportunity.id}`;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-6 py-8 print:max-w-none print:p-0">
      <div className="flex justify-end"><PosterPrintButton /></div>
      <article className="print-poster grid min-h-[620px] place-items-center gap-8 border-[10px] p-10 text-center sm:p-16" style={{ borderColor: opportunity.color }}>
        <div className="flex flex-col gap-3">
          <p className="font-mono text-xs font-medium uppercase tracking-[0.22em] text-muted-foreground">Santa Teresa ASB needs you</p>
          <h1 className="text-4xl font-semibold tracking-tight text-foreground sm:text-6xl">{opportunity.title}</h1>
          <p className="text-xl text-foreground sm:text-2xl">{format(new Date(opportunity.startsAt), "EEEE, MMMM d · h:mm a")}–{format(new Date(opportunity.endsAt), "h:mm a")}</p>
          <p className="text-lg text-muted-foreground sm:text-xl">{opportunity.location} · {opportunity.hoursValue} volunteer hour{opportunity.hoursValue === 1 ? "" : "s"}</p>
        </div>
        <div className="flex flex-col items-center gap-3">
          <QRCodeSVG value={signupUrl} size={250} level="M" includeMargin />
          <p className="text-sm text-muted-foreground">Scan to sign up</p>
        </div>
      </article>
    </div>
  );
}
