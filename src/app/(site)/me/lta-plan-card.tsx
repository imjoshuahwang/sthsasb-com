"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { LtaPlanEntry, LtaPlan } from "@/lib/data/core/lta-plan";
import { saveLtaPlanAction, saveLtaRecapAction } from "./lta-plan-actions";

const fields: { key: keyof LtaPlan; label: string; max: number }[] = [
  { key: "activity", label: "Activity", max: 80 },
  { key: "speakers", label: "Speakers", max: 80 },
  { key: "music", label: "Music", max: 80 },
  { key: "games", label: "Lawn games", max: 80 },
  { key: "space", label: "Where", max: 80 },
  { key: "notes", label: "Notes", max: 280 },
];
const empty: LtaPlan = { activity: "", speakers: "", music: "", games: "", space: "", notes: "" };

export function LtaPlanCard({ entry, today }: { entry: LtaPlanEntry; today: string }) {
  const router = useRouter();
  const [plan, setPlan] = useState<LtaPlan>(entry.plan ?? empty);
  const [recap, setRecap] = useState<string[]>(entry.recap ?? ["", "", ""]);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const canPlan = today < entry.ltaDate;
  const canRecap = today >= entry.ltaDate;
  const submit = (kind: "plan" | "recap") => {
    setError("");
    startTransition(async () => {
      const key = { tableId: entry.tableId, weekStart: entry.weekStart };
      const result = kind === "plan"
        ? await saveLtaPlanAction({ ...key, plan })
        : await saveLtaRecapAction({ ...key, recap });
      if (!result.ok) setError(result.error);
      else router.refresh();
    });
  };
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-base font-semibold">LTA plan · {entry.ltaDate}</h2>
      {canPlan ? (
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submit("plan"); }}>
          {fields.map(({ key, label, max }) => (
            <label key={key} className="grid gap-1 text-sm font-medium">
              {label}
              {key === "notes" ? (
                <Textarea maxLength={max} value={plan[key]} onChange={(e) => setPlan({ ...plan, [key]: e.target.value })} />
              ) : (
                <Input maxLength={max} required={key === "activity"} value={plan[key]} onChange={(e) => setPlan({ ...plan, [key]: e.target.value })} />
              )}
            </label>
          ))}
          <Button className="sm:col-span-2" disabled={pending} type="submit">Save plan</Button>
        </form>
      ) : entry.plan ? (
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          {fields.filter(({ key }) => entry.plan?.[key]).map(({ key, label }) => <div key={key}><dt className="font-medium">{label}</dt><dd className="whitespace-pre-wrap break-words">{entry.plan?.[key]}</dd></div>)}
        </dl>
      ) : <p className="mt-2 text-sm">No plan</p>}
      {canRecap && (
        <form className="mt-5 grid gap-2" onSubmit={(e) => { e.preventDefault(); submit("recap"); }}>
          <h3 className="text-sm font-semibold">Recap</h3>
          {[0, 1, 2].map((i) => <Input key={i} aria-label={`Recap line ${i + 1}`} maxLength={120} value={recap[i] ?? ""} onChange={(e) => setRecap([0, 1, 2].map((j) => j === i ? e.target.value : recap[j] ?? ""))} />)}
          <Button variant="outline" disabled={pending} type="submit">Save recap</Button>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </section>
  );
}
