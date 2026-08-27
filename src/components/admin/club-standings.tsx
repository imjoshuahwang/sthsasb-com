import { CircleAlert, CircleCheck, CircleDashed, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/shell/empty-state";
import type { ActivationState, ClubStanding } from "@/lib/clubs";
import { STICKY_HEAD, TABLE_SCROLLER } from "@/components/admin/table-shell";

/**
 * Every club, and whether it is actually cleared to spend.
 *
 * This is the one screen that answers "will this club's RPO survive the
 * meeting" before the meeting, rather than after. The order is by consequence:
 * clubs with money on the line first, then clubs that will hit this the moment
 * they ask for anything, then everyone who is fine.
 */

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

const ACTIVATION_LABEL: Record<ActivationState, string> = {
  approved: "Activated",
  tabled: "Activation tabled",
  missing: "Not in the index",
  "not-required": "Not required",
};

const ACTIVATION_TONE: Record<ActivationState, string> = {
  approved: "bg-[#f0fdf4] text-[#15803d] ring-[#bbf7d0]",
  tabled: "bg-[#fffbeb] text-[#b45309] ring-[#fde68a]",
  missing: "bg-muted text-muted-foreground ring-border",
  "not-required": "bg-muted text-muted-foreground ring-border",
};

const ACTIVATION_ICON: Record<ActivationState, typeof CircleCheck> = {
  approved: CircleCheck,
  tabled: CircleAlert,
  missing: CircleDashed,
  "not-required": Minus,
};

/** Consequence first: money at risk, then clubs that will trip on this next time they ask. */
function rank(s: ClubStanding): number {
  if (s.atRisk.length) return 0;
  if (s.readyToResubmit.length) return 1;
  if (s.kind === "club" && s.activation === "tabled") return 2;
  if (s.kind === "club" && s.activation === "missing") return 3;
  if (s.kind === "club") return 4;
  return 5;
}

export function ClubStandings({ standings }: { standings: ClubStanding[] }) {
  if (standings.length === 0) {
    return <EmptyState title="No clubs on file yet." hint="Clubs appear here once a form or a paperwork row names them." />;
  }

  const rows = [...standings].sort((a, b) => rank(a) - rank(b) || a.club.localeCompare(b.club));

  return (
    <div className={TABLE_SCROLLER}>
      <table className={cn("w-full min-w-[720px] border-collapse text-sm", STICKY_HEAD)}>
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th className="min-w-44 px-3 py-2 text-left font-medium">Club</th>
            <th className="w-44 px-3 py-2 text-left font-medium">Activation</th>
            <th className="w-28 px-3 py-2 text-left font-medium">Info form</th>
            <th className="w-24 px-3 py-2 text-right font-medium">Requests</th>
            <th className="w-28 px-3 py-2 text-right font-medium">Asked for</th>
            <th className="w-56 px-3 py-2 text-left font-medium">Consequence</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => {
            const Icon = ACTIVATION_ICON[s.activation];
            return (
              <tr key={s.key} className="border-t border-border align-top">
                <td className="px-3 py-2 font-medium text-foreground">
                  {s.club}
                  {s.kind !== "club" && (
                    <span className="ml-1.5 font-mono text-[10px] uppercase tracking-wide text-muted-foreground">
                      {s.kind === "asb" ? "ASB" : "Athletics"}
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
                      ACTIVATION_TONE[s.activation],
                    )}
                  >
                    <Icon className="size-3" />
                    {ACTIVATION_LABEL[s.activation]}
                  </span>
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">{s.infoForm ? "On file" : "—"}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                  {s.requests.length || "—"}
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                  {s.requestedAmount ? money.format(s.requestedAmount) : "—"}
                </td>
                <td className="px-3 py-2 text-xs">
                  {s.atRisk.length ? (
                    <span className="text-[#b45309]">
                      {s.atRisk.length} pending request{s.atRisk.length === 1 ? "" : "s"}
                      {s.atRiskAmount ? ` · ${money.format(s.atRiskAmount)}` : ""} will be tabled
                    </span>
                  ) : s.readyToResubmit.length ? (
                    <span className="text-[#15803d]">
                      {s.readyToResubmit.length} tabled request{s.readyToResubmit.length === 1 ? "" : "s"} can go back on the agenda
                    </span>
                  ) : s.kind === "club" && s.activation !== "approved" && s.requests.length ? (
                    // Only clubs that actually ask for money get a warning here.
                    // Most of the "not in the index" rows are clubs that have
                    // never filed an RPO, and flagging those is crying wolf.
                    <span className="text-muted-foreground">Its next request gets tabled</span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
