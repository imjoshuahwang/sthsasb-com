"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { EmptyState } from "@/components/shell/empty-state";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import type { ActionResult } from "@/lib/actions";
import type { Crew, CrewSession } from "@/lib/data/api/crews";
import {
  addCrewMembersAction, createCrewAction, createCrewPracticeAction, removeCrewMembersAction,
} from "@/app/admin/crews/actions";
import { buildPractice, parseEmails, type PracticeForm } from "./crews-model";

export interface CrewRow {
  crew: Crew;
  members: string[];
  practices: CrewSession[];
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const selectClass = "h-8 rounded-md border border-input bg-transparent px-2 text-sm";

/** Runs an action, toasts the outcome, refreshes the page data on success. */
function useCrewAction() {
  const router = useRouter();
  const { pending, run } = useAdminAction();
  async function go<T>(action: () => Promise<ActionResult<T>>, success: string): Promise<ActionResult<T>> {
    const result = await run(action, success);
    if (result.ok) {
      toast.success(success);
      router.refresh();
    } else {
      toast.error(result.error);
    }
    return result;
  }
  return { pending, go };
}

export function CrewsView({ rows }: { rows: CrewRow[] }) {
  return (
    <div className="flex flex-col gap-4">
      <NewCrewForm />
      {rows.length === 0 ? (
        <EmptyState title="No crews yet" hint="Create a class or club crew to schedule practices." />
      ) : (
        rows.map((row) => <CrewCard key={row.crew.id} row={row} />)
      )}
    </div>
  );
}

function NewCrewForm() {
  const { pending, go } = useCrewAction();
  const [kind, setKind] = useState<"class" | "club">("class");
  const [name, setName] = useState("");
  const [classYear, setClassYear] = useState("");
  const [clubName, setClubName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    const result = await go(
      () => createCrewAction({
        kind, name,
        ...(kind === "class" ? { classYear: Number(classYear) || undefined } : { clubName }),
      }),
      "Crew created.",
    );
    if (result.ok) { setName(""); setClassYear(""); setClubName(""); } else setError(result.error);
  }

  return (
    <form
      noValidate
      onSubmit={(e) => { e.preventDefault(); void submit(); }}
      className="flex flex-col gap-2 rounded-xl border border-border p-4"
    >
      <FormErrorSummary id="crew-form-error" error={error} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[auto_minmax(10rem,1fr)_minmax(8rem,1fr)_auto]">
        <select value={kind} onChange={(e) => setKind(e.target.value as "class" | "club")} aria-label="Crew type" className={selectClass}>
          <option value="class">Class</option>
          <option value="club">Club</option>
        </select>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Crew name" aria-label="Crew name" className="h-8" />
        {kind === "class" ? (
          <Input
            value={classYear} onChange={(e) => setClassYear(e.target.value)} inputMode="numeric"
            placeholder="Class year" aria-label="Class year" className="h-8"
          />
        ) : (
          <Input value={clubName} onChange={(e) => setClubName(e.target.value)} placeholder="Club" aria-label="Club" className="h-8" />
        )}
        <Button type="submit" size="sm" disabled={pending}>Create crew</Button>
      </div>
    </form>
  );
}

function CrewCard({ row }: { row: CrewRow }) {
  const { crew, members, practices } = row;
  const { pending, go } = useCrewAction();
  const [emails, setEmails] = useState("");
  const [open, setOpen] = useState(false);

  async function add() {
    const list = parseEmails(emails);
    if (list.length === 0) return;
    const result = await go(() => addCrewMembersAction({ crewId: crew.id, emails: list }), "Members added.");
    if (result.ok) setEmails("");
  }

  return (
    <section aria-label={crew.name} className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-medium text-foreground">{crew.name}</h2>
        <Badge variant="outline">{crew.kind === "class" ? `Class of ${crew.classYear}` : crew.clubName}</Badge>
      </header>

      <div className="flex flex-col gap-1">
        <p className="label text-muted-foreground">Practices</p>
        {practices.length === 0 ? (
          <p className="text-sm text-muted-foreground">None scheduled.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {practices.slice(0, 5).map((p) => (
              <li key={p.opportunityId} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-sm">
                <span>{formatOpportunityWhen(p.startsAt, p.endsAt)}</span>
                <span className="text-muted-foreground">{p.spot}</span>
              </li>
            ))}
          </ul>
        )}
        {practices.length > 5 ? <p className="text-xs text-muted-foreground">{practices.length - 5} more</p> : null}
        {open ? (
          <PracticeFormPanel crewId={crew.id} onDone={() => setOpen(false)} />
        ) : (
          <Button variant="outline" size="sm" className="mt-1 self-start" onClick={() => setOpen(true)}>
            Add practice
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <p className="label text-muted-foreground">Members ({members.length})</p>
        {members.length > 0 ? (
          <ul className="flex flex-col divide-y divide-border">
            {members.map((email) => (
              <li key={email} className="flex items-center justify-between gap-2 py-1 text-sm">
                <span className="min-w-0 truncate">{email}</span>
                <Button
                  variant="ghost" size="xs" disabled={pending} aria-label={`Remove ${email}`}
                  onClick={() => void go(() => removeCrewMembersAction({ crewId: crew.id, emails: [email] }), "Member removed.")}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <form noValidate onSubmit={(e) => { e.preventDefault(); void add(); }} className="flex flex-col gap-2 sm:flex-row">
          <Textarea
            value={emails} onChange={(e) => setEmails(e.target.value)} rows={2}
            placeholder="Student emails" aria-label={`Student emails for ${crew.name}`} className="min-h-0"
          />
          <Button type="submit" size="sm" variant="outline" disabled={pending} className="self-start">Add members</Button>
        </form>
      </div>
    </section>
  );
}

function PracticeFormPanel({ crewId, onDone }: { crewId: string; onDone: () => void }) {
  const { pending, go } = useCrewAction();
  const [form, setForm] = useState<PracticeForm>({
    title: "Practice", spot: "", startTime: "15:30", durationMinutes: "60", hoursValue: "1",
    weekdays: [], startsOn: "", endsOn: "",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<PracticeForm>) => { setForm((f) => ({ ...f, ...patch })); setError(null); };

  async function submit() {
    const built = buildPractice(form);
    if ("error" in built) { setError(built.error); return; }
    const result = await go(() => createCrewPracticeAction({ crewId, ...built.input }), "Practices scheduled.");
    if (result.ok) onDone(); else setError(result.error);
  }

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex flex-col gap-2 pt-1">
      <FormErrorSummary id={`practice-error-${crewId}`} error={error} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Input value={form.title} onChange={(e) => set({ title: e.target.value })} aria-label="Practice title" placeholder="Title" className="h-8" />
        <Input value={form.spot} onChange={(e) => set({ spot: e.target.value })} aria-label="Practice spot" placeholder="Spot" className="h-8" />
        <Input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} aria-label="Start time" className="h-8" />
        <Input
          value={form.durationMinutes} onChange={(e) => set({ durationMinutes: e.target.value })} inputMode="numeric"
          aria-label="Minutes" placeholder="Minutes" className="h-8"
        />
        <Input
          value={form.hoursValue} onChange={(e) => set({ hoursValue: e.target.value })} inputMode="decimal"
          aria-label="Hours per practice" placeholder="Hours" className="h-8"
        />
        <span />
        <Input type="date" value={form.startsOn} onChange={(e) => set({ startsOn: e.target.value })} aria-label="First date" className="h-8" />
        <Input type="date" value={form.endsOn} onChange={(e) => set({ endsOn: e.target.value })} aria-label="Last date" className="h-8" />
      </div>
      <div role="group" aria-label="Weekdays" className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map((label, day) => {
          const on = form.weekdays.includes(day);
          return (
            <Button
              key={label} type="button" size="sm" variant={on ? "default" : "outline"} aria-pressed={on}
              onClick={() => set({ weekdays: on ? form.weekdays.filter((d) => d !== day) : [...form.weekdays, day] })}
            >
              {label}
            </Button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>Schedule</Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>Cancel</Button>
      </div>
    </form>
  );
}
