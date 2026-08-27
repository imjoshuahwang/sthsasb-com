import { redirect } from "next/navigation";
import { format } from "date-fns";
import { Narrow } from "@/components/shell/page-header";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { SEMESTERS, roundUpHours } from "@/lib/hours";

/**
 * A printable hours record. Students get asked for this by scholarship
 * applications, NHS, and the occasional parent — before this page the answer
 * was a screenshot of a dashboard.
 */
export default async function PrintableHoursPage() {
  const session = await getSession();
  if (!session) redirect("/login?return=/me/print");
  const { entries, total } = await db.getHours(session.email);

  return (
    <Narrow className="max-w-2xl">
      <div className="print:p-0">
        <div className="flex items-baseline justify-between border-b border-border pb-3">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-foreground">Volunteer hours record</h1>
            <p className="text-sm text-muted-foreground">Santa Teresa High School ASB</p>
          </div>
          <p className="font-mono text-xs text-muted-foreground">
            Generated {format(new Date(), "MMM d, yyyy")}
          </p>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Student</dt>
          <dd className="text-foreground">{session.name}</dd>
          <dt className="text-muted-foreground">School email</dt>
          <dd className="font-mono text-xs text-foreground">{session.email}</dd>
          <dt className="text-muted-foreground">Total hours</dt>
          <dd className="font-medium text-foreground">{roundUpHours(total)}</dd>
        </dl>

        {SEMESTERS.map((sem) => {
          const from = new Date(sem.startsAt).getTime();
          const to = new Date(sem.endsAt).getTime();
          const rows = entries.filter((h) => {
            const t = new Date(h.createdAt).getTime();
            return t >= from && t < to;
          });
          if (rows.length === 0) return null;
          const sum = roundUpHours(rows.reduce((acc, h) => acc + h.hours, 0));
          return (
            <div key={sem.id} className="mt-6">
              <h2 className="flex items-baseline justify-between text-sm font-medium text-foreground">
                <span>{sem.label}</span>
                <span className="font-mono tabular-nums">{sum}h</span>
              </h2>
              <table className="mt-1.5 w-full border-collapse text-sm">
                <tbody>
                  {rows.map((h) => (
                    <tr key={h.id} className="border-b border-border last:border-b-0">
                      <td className="py-1.5 pr-3 text-foreground">{h.opportunityTitle ?? h.note ?? "Adjustment"}</td>
                      <td className="w-28 py-1.5 font-mono text-xs text-muted-foreground">
                        {format(new Date(h.createdAt), "MMM d, yyyy")}
                      </td>
                      <td className="w-12 py-1.5 text-right font-mono tabular-nums text-foreground">
                        {roundUpHours(h.hours)}h
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        })}

        <p className="mt-8 border-t border-border pt-3 text-xs leading-relaxed text-muted-foreground">
          Every hour on this record was confirmed by an ASB advisor after the fact — signing up for a
          shift does not award hours on its own. Questions: the ASB office, Room 803.
        </p>
      </div>
    </Narrow>
  );
}
