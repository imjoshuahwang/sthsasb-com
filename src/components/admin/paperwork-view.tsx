"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { ExternalLink, Search } from "lucide-react";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { EmptyState } from "@/components/shell/empty-state";
import { StatTile } from "@/components/shell/stat-tile";
import { todayStamp } from "@/components/admin/csv";
import { bestScore } from "@/lib/search";
import { buildClubStandings, requestVerdict, standingFor, type RequestVerdict } from "@/lib/clubs";
import { cn } from "@/lib/utils";
import { useSlashFocus } from "@/lib/hooks/use-slash-focus";
import type { ClubSubmission, MeetingRecord, PaperworkItem, PaperworkKind, PaperworkStatus } from "@/lib/types";
import { STICKY_HEAD, TableScroller } from "@/components/admin/table-shell";

const KINDS: { id: PaperworkKind | "all"; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "rpo", label: "RPOs" },
  { id: "fundraiser", label: "Fundraisers" },
  { id: "activation", label: "Club activations" },
  { id: "transfer", label: "Transfers" },
];

const STATUS_TONE: Record<PaperworkStatus, string> = {
  approved: "bg-[#f0fdf4] text-[#15803d] ring-[#bbf7d0]",
  tabled: "bg-[#fffbeb] text-[#b45309] ring-[#fde68a]",
  rejected: "bg-destructive/10 text-destructive ring-destructive/20",
  submitted: "bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]",
  draft: "bg-muted text-muted-foreground ring-border",
  completed: "bg-muted text-muted-foreground ring-border",
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** How a club's activation standing reads on the row it affects. */
const VERDICT_TONE: Record<RequestVerdict["state"], string> = {
  ok: "",
  "not-required": "",
  "will-table": "text-[#b45309]",
  "was-tabled": "text-[#b45309]",
  resubmit: "text-[#15803d]",
};

export function PaperworkView({
  items,
  meetings,
  clubForms,
  initialStatus,
  initialKind,
  initialBlocked = false,
}: {
  items: PaperworkItem[];
  meetings: MeetingRecord[];
  clubForms: ClubSubmission[];
  initialStatus: string;
  initialKind: string;
  initialBlocked?: boolean;
}) {
  const [kind, setKind] = useState<PaperworkKind | "all">(
    (KINDS.some((k) => k.id === initialKind) ? initialKind : "all") as PaperworkKind | "all",
  );
  const [status, setStatus] = useState<PaperworkStatus | "all">(
    (["approved", "tabled", "rejected", "submitted", "draft", "completed"].includes(initialStatus)
      ? initialStatus
      : "all") as PaperworkStatus | "all",
  );
  const [query, setQuery] = useState("");
  const [blockedOnly, setBlockedOnly] = useState(initialBlocked);
  const searchRef = useSlashFocus();

  // The club -> activation join. Recomputed here rather than on the server so
  // that filtering stays instant: it is a pass over a few dozen rows.
  const verdicts = useMemo(() => {
    const standings = buildClubStandings(items, clubForms);
    return new Map(items.map((i) => [i.id, requestVerdict(i, standingFor(standings, i.club))] as const));
  }, [items, clubForms]);

  const blockedCount = useMemo(
    () => items.filter((i) => verdicts.get(i.id)?.state === "will-table").length,
    [items, verdicts],
  );
  const blockedAmount = useMemo(
    () =>
      items
        .filter((i) => verdicts.get(i.id)?.state === "will-table")
        .reduce((sum, i) => sum + (i.amount ?? 0), 0),
    [items, verdicts],
  );

  const shown = useMemo(
    () =>
      items.filter((i) => {
        if (kind !== "all" && i.kind !== kind) return false;
        if (status !== "all" && i.status !== status) return false;
        if (query.trim() && bestScore([i.club, i.summary, i.asbLabel], query.trim()) < 0.45) return false;
        if (blockedOnly) {
          const v = verdicts.get(i.id)?.state;
          if (v !== "will-table" && v !== "was-tabled" && v !== "resubmit") return false;
        }
        return true;
      }),
    [items, kind, status, query, blockedOnly, verdicts],
  );

  const approvedTotal = items.filter((i) => i.kind === "rpo" && i.status === "approved").reduce((s, i) => s + (i.amount ?? 0), 0);
  const tabledCount = items.filter((i) => i.status === "tabled").length;
  const missingPo = items.filter((i) => i.kind === "rpo" && i.status === "approved" && !i.poNumber).length;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <StatTile label="RPO $ approved" value={money.format(approvedTotal)} sub="this school year" />
        <StatTile
          label="Will be tabled"
          value={blockedCount}
          sub={blockedAmount ? `${money.format(blockedAmount)} on hold` : "no activation on file"}
          href="/admin/clubs"
          tone={blockedCount ? "warn" : "good"}
        />
        <StatTile label="Tabled" value={tabledCount} sub="blocking a club" tone={tabledCount ? "warn" : "good"} />
        <StatTile label="Missing PO #" value={missingPo} sub="approved but unnumbered" tone={missingPo ? "warn" : "good"} />
        <StatTile label="Meetings" value={meetings.length} sub="minutes on file" />
      </div>

      {missingPo > 0 && (
        <p className="rounded-xl bg-[#fffbeb] px-3.5 py-2.5 text-xs leading-relaxed text-[#92400e] ring-1 ring-[#fde68a]">
          <span className="font-medium">Known gap:</span> the PO-number column is empty on every approved
          RPO in the ASB tracker — the real numbers live only in the district finance clerk&apos;s
          separate sheet. This page shows that honestly rather than filling the column with a guess.
        </p>
      )}

      <div className="print-controls flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-0.5 rounded-lg bg-muted p-0.5">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kind === k.id}
              onClick={() => setKind(k.id)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                kind === k.id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {k.label}
              <span className="ml-1.5 font-mono tabular-nums opacity-60">
                {k.id === "all" ? items.length : items.filter((i) => i.kind === k.id).length}
              </span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
          {(["all", "submitted", "approved", "tabled"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                "rounded-md px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                status === s ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {s}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={blockedOnly}
          onClick={() => setBlockedOnly((b) => !b)}
          className={cn(
            "h-8 rounded-lg px-2.5 text-xs font-medium ring-1 transition-colors",
            blockedOnly
              ? "bg-[#fffbeb] text-[#92400e] ring-[#fde68a]"
              : "text-muted-foreground ring-border hover:text-foreground",
          )}
        >
          Activation blocked
          <span className="ml-1.5 font-mono tabular-nums opacity-60">{blockedCount}</span>
        </button>
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 ring-1 ring-border focus-within:ring-2 focus-within:ring-foreground/70 sm:max-w-xs">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Club, vendor or purpose  /"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
        <ExportCsvButton
          rows={shown.map((i) => ({
            kind: i.kind, club: i.club, summary: i.summary, amount: i.amount ?? "",
            status: i.status, meeting: i.meetingNumber ?? "", date: i.meetingDate ?? "",
            asbLabel: i.asbLabel ?? "", poNumber: i.poNumber ?? "", tabledReason: i.tabledReason ?? "",
          }))}
          filename={`asb-paperwork-${kind}-${todayStamp()}.csv`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_280px]">
        {shown.length === 0 ? (
          <EmptyState title="Nothing matches." hint="Clear the filters, or search by club name." />
        ) : (
          <TableScroller>
            <table className={cn("w-full min-w-[760px] border-collapse text-sm", STICKY_HEAD)}>
              <thead>
                <tr className="text-xs text-muted-foreground">
                  <th className="w-24 px-3 py-2 text-left font-medium">Status</th>
                  <th className="min-w-40 px-3 py-2 text-left font-medium">Club</th>
                  <th className="px-3 py-2 text-left font-medium">Purpose</th>
                  <th className="w-24 px-3 py-2 text-right font-medium">Amount</th>
                  <th className="w-28 px-3 py-2 text-left font-medium">Meeting</th>
                  <th className="w-16 px-3 py-2 text-left font-medium">Label</th>
                  <th className="w-10 px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {shown.map((i) => (
                  <tr key={i.id} className="border-t border-border align-top">
                    <td className="px-3 py-2">
                      <span className={cn("inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ring-1 ring-inset", STATUS_TONE[i.status])}>
                        {i.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-medium text-foreground">{i.club}</td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {i.summary}
                      {i.tabledReason && (
                        <span className="mt-0.5 block text-[11px] text-[#b45309]">Tabled: {i.tabledReason}</span>
                      )}
                      {(() => {
                        const v = verdicts.get(i.id);
                        if (!v?.reason) return null;
                        // The council already wrote the reason on a tabled row;
                        // repeating it underneath is noise, not evidence.
                        if (v.state === "was-tabled" && i.tabledReason) return null;
                        return <span className={cn("mt-0.5 block text-[11px]", VERDICT_TONE[v.state])}>{v.reason}</span>;
                      })()}
                    </td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                      {i.amount != null ? money.format(i.amount) : "—"}
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">
                      {i.meetingNumber ? `#${i.meetingNumber}` : "—"}
                      {i.meetingDate ? ` · ${format(new Date(`${i.meetingDate}T12:00:00`), "MMM d")}` : ""}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{i.asbLabel ?? "—"}</td>
                    <td className="px-3 py-2">
                      {i.sourceUrl && (
                        <a
                          href={i.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          title="Open the authoritative copy in Drive"
                          className="text-muted-foreground hover:text-foreground"
                        >
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroller>
        )}

        <aside className="flex flex-col gap-2">
          <h3 className="text-sm font-medium tracking-tight text-foreground">Meetings</h3>
          {meetings.map((m) => (
            <div key={m.id} className="rounded-xl bg-card p-3 ring-1 ring-border">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-medium text-foreground">Meeting #{m.number}</p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {format(new Date(`${m.date}T12:00:00`), "MMM d")}
                </p>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {m.present.length} present · advisor {m.advisor}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {m.counts.activations} activations · {m.counts.rpos} RPOs · {m.counts.fundraisers} fundraisers
                {m.counts.tabled > 0 && <span className="text-[#b45309]"> · {m.counts.tabled} tabled</span>}
              </p>
              {m.docUrl && (
                <a
                  href={m.docUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  Minutes <ExternalLink className="size-3" />
                </a>
              )}
            </div>
          ))}
        </aside>
      </div>
    </div>
  );
}
