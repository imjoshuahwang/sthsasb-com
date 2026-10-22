import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getCachedRosterHours } from "@/lib/data/admin-cache";
import { isStudentEmail, properName } from "@/lib/students";
import { GRADE_LABELS } from "@/lib/types";
import { SCHOOL_TIME_ZONE } from "@/lib/types/schedule";
import { loadSignupsContentData } from "../signups/load";
import { PrintButton } from "./print-button";
import { DEFAULT_HOURS_GOAL, gradePages } from "./print-model";

// /admin/print            hours report, one table (page) per grade
// /admin/print?view=signin[&opportunityId=]  event sign-in sheet
// The admin shell chrome is hidden in print by the rules below.
const PRINT_CSS = `
@media print {
  aside, header { display: none !important; }
  main { padding: 0 !important; }
  main > div { max-width: none !important; margin: 0 !important; padding: 0 !important; }
  .print-page { break-after: page; }
  .print-page:last-child { break-after: auto; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
}
@page { margin: 0.6in; }
`;

const th = "border-b border-foreground px-2 py-1.5 text-left text-xs font-medium uppercase";
const td = "border-b border-border px-2 py-2 text-sm";

export default async function AdminPrintPage({ searchParams }: PageProps<"/admin/print">) {
  const session = await getSession();
  if (!session?.isStaff) redirect("/login?next=/admin");

  const params = await searchParams;
  const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const signin = pick(params?.view) === "signin";

  return (
    <div className="flex flex-col gap-6">
      <style>{PRINT_CSS}</style>
      <div className="flex justify-end print:hidden">
        <PrintButton />
      </div>
      {signin ? <SignInSheet requestedId={pick(params?.opportunityId)} /> : <HoursReport />}
    </div>
  );
}

async function HoursReport() {
  const { roster, hours } = await getCachedRosterHours();
  const totals = new Map(hours);
  const rows = roster
    .filter(({ email }) => isStudentEmail(email))
    .map(({ email, name, gradeLevel }) => ({
      email,
      name: properName(name),
      gradeLevel,
      total: Math.round((totals.get(email)?.total ?? 0) * 100) / 100,
    }));

  return (
    <>
      {gradePages(rows).map(({ grade, rows: list }) => (
        <section key={grade ?? "none"} className="print-page flex flex-col gap-4">
          <h1 className="text-xl font-medium">{grade ? GRADE_LABELS[grade] : "No grade"}</h1>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Name</th>
                <th className={th}>Grade</th>
                <th className={`${th} text-right`}>Hours</th>
                <th className={`${th} text-right`}>Goal</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.email}>
                  <td className={td}>{r.name}</td>
                  <td className={td}>{r.gradeLevel ?? ""}</td>
                  <td className={`${td} text-right tabular-nums`}>{r.total}</td>
                  <td className={`${td} text-right tabular-nums`}>{DEFAULT_HOURS_GOAL}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-10 w-72 border-t border-foreground pt-1 text-xs">Advisor signature</p>
        </section>
      ))}
    </>
  );
}

async function SignInSheet({ requestedId }: { requestedId?: string }) {
  const { roster, selectedOpportunity } = await loadSignupsContentData(requestedId);
  if (!selectedOpportunity) return <p className="text-sm">No event.</p>;
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: SCHOOL_TIME_ZONE, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(new Date(selectedOpportunity.startsAt));
  const rows = roster.filter((s) => s.state === "active" && s.slot === "confirmed");

  return (
    <section className="print-page flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-medium">{selectedOpportunity.title}</h1>
        <p className="text-sm">{when} · {selectedOpportunity.location}</p>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={th}>Name</th>
            <th className={`${th} w-1/2`}>Signature</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id}>
              <td className={`${td} h-10`}>{properName(s.studentName)}</td>
              <td className={td} />
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-10 w-72 border-t border-foreground pt-1 text-xs">Advisor signature</p>
    </section>
  );
}
