import { schoolMonthDayTime } from "@/lib/school-format";
import type { ResolvedSignup, Opportunity } from "@/lib/types";
import { ReflectionLine } from "@/components/admin/reflection-line";
import { RemoveSignupDialog } from "@/components/admin/remove-signup-dialog";

export function StudentSignupsPanel({ signups }: { signups: (ResolvedSignup & { opportunity: Opportunity })[] }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="border-b border-border px-4 py-3"><h3 className="text-sm font-medium text-foreground">Active signups</h3><p className="text-xs text-muted-foreground">Removing a signup requires a note for the student.</p></div>
      {signups.length === 0 ? <p className="px-4 py-6 text-sm text-muted-foreground">No active signups.</p> : <ul className="divide-y divide-border">
        {signups.map((signup) => <li key={signup.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0"><p className="text-sm font-medium text-foreground">{signup.opportunity.title}</p><p className="text-xs text-muted-foreground">{schoolMonthDayTime(signup.opportunity.startsAt)} · {signup.slot === "confirmed" ? "Confirmed" : `Waitlist #${signup.position}`}</p>{signup.reflection?.trim() && <div className="mt-1"><ReflectionLine reflection={signup.reflection} reflectedAt={signup.reflectedAt} /></div>}</div>
          <RemoveSignupDialog signupId={signup.id} studentName={signup.studentName} />
        </li>)}
      </ul>}
    </section>
  );
}
