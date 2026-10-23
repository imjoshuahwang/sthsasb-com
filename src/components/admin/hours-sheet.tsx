"use client";

import { useDeferredValue, useId, useMemo, useState, type KeyboardEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { SearchIcon, XIcon } from "lucide-react";
import { Table, TableBody, TableHeader, TableHead, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { cn } from "@/lib/utils";
import { createRosterIndex, searchRoster, visibleRosterSearchResults } from "@/lib/student-search";
import type { StudentHoursRow } from "@/components/admin/student-hours-types";
import { BulkAdjustDialog } from "./hours-roster/bulk-adjust-dialog";
import { SelectionBar } from "./hours-roster/selection-bar";
import { DesktopRosterRows, EmptyRoster, MobileRosterCard, NoSearchResults, SortableHead, highlightText } from "./hours-roster/roster-parts";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import { toast } from "sonner";
import { setPermissionSlipsAction } from "@/app/admin/students/slip-actions";
import { withSlipOverrides, pruneFailed, selectionAfterBulk, selectionSummary, sortRows, type BulkFailure, type Population, type RosterRow, type SortDirection, type SortKey } from "./hours-roster/model";

function getResultDescription(count: number, query: string, selected: boolean) {
  if (!query.trim()) return `${count} people`;
  return selected ? `1 selected from ${count} matches` : `${count} ${count === 1 ? "match" : "matches"}`;
}

/** Canonical staff-only roster browse surface at /admin/hours?tab=students. */
export function HoursSheet({ students: serverStudents }: { students: StudentHoursRow[] }) {
  const [slipOverrides, setSlipOverrides] = useState<Record<string, boolean>>({});
  const students = useMemo(() => withSlipOverrides(serverStudents, slipOverrides), [serverStudents, slipOverrides]);
  const { pending: slipPending, run: runSlips } = useAdminAction();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState<BulkFailure[]>([]);
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [selectedResultEmail, setSelectedResultEmail] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState(0);
  const [sort, setSort] = useState<{ key: SortKey; direction: SortDirection }>({ key: "name", direction: "ascending" });
  const resultListId = useId();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const population: Population = searchParams.get("tab") === "staff" ? "staff" : "students";
  const shownPopulation = useMemo(() => students.filter((student) => population === "students" ? student.isStudent : !student.isStudent), [students, population]);
  const rosterIndex = useMemo(() => createRosterIndex(shownPopulation), [shownPopulation]);
  const matches = useMemo(() => searchRoster(rosterIndex, deferredQuery), [rosterIndex, deferredQuery]);
  const visibleMatches = useMemo(() => visibleRosterSearchResults(matches), [matches]);
  const hasQuery = deferredQuery.trim().length > 0;
  const selectedResultExists = selectedResultEmail !== null && matches.some((match) => match.item.email === selectedResultEmail);
  const rows = useMemo(() => sortRows(selectedResultExists ? matches.filter((match) => match.item.email === selectedResultEmail) : matches, sort.key, sort.direction, hasQuery), [hasQuery, matches, selectedResultEmail, selectedResultExists, sort]);
  const counts = { students: students.filter((student) => student.isStudent).length, staff: students.filter((student) => !student.isStudent).length };
  const allShownSelected = rows.length > 0 && rows.every(({ item }) => selected.has(item.email));
  const someShownSelected = rows.some(({ item }) => selected.has(item.email));
  const selectedStudents = shownPopulation.filter((student) => selected.has(student.email));
  const liveFailed = pruneFailed(failed, selected);
  const summary = selectionSummary(selected, rows.map(({ item }) => item.email));
  const csvRows = rows.map(({ item }) => ({ name: item.displayLabel, email: item.email, grade: item.gradeLevel ?? "", totalHours: item.total }));

  function setSlip(email: string, onFile: boolean) { setSlipOverrides((previous) => ({ ...previous, [email]: onFile })); }

  async function markSlips() {
    const emails = selectedStudents.map((student) => student.email);
    const result = await runSlips(() => setPermissionSlipsAction({ emails, onFile: true }));
    if (!result.ok) { toast.error(result.error); return; }
    setSlipOverrides((previous) => ({ ...previous, ...Object.fromEntries(emails.map((email) => [email, true])) }));
    toast.success(`Slip received for ${result.data.updated} student${result.data.updated === 1 ? "" : "s"}`);
  }

  function setPopulation(next: Population) {
    if (next === population) return;
    setSelected(new Set());
    setFailed([]);
    setSelectedResultEmail(null);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function toggle(email: string) {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(email)) next.delete(email); else next.add(email);
      return next;
    });
  }

  function toggleSelect(email: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(email)) next.delete(email); else next.add(email);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelected((previous) => {
      const next = new Set(previous);
      if (allShownSelected) rows.forEach(({ item }) => next.delete(item.email)); else rows.forEach(({ item }) => next.add(item.email));
      return next;
    });
  }

  function clearSearch() { setQuery(""); setSelectedResultEmail(null); setActiveResult(0); }

  function selectSearchResult(match: RosterRow) {
    setSelectedResultEmail(match.item.email);
    setExpanded((previous) => new Set(previous).add(match.item.email));
    requestAnimationFrame(() => document.getElementById(`roster-row-${encodeURIComponent(match.item.email)}`)?.scrollIntoView({ block: "nearest" }));
  }

  function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && (query || selectedResultEmail)) { event.preventDefault(); clearSearch(); return; }
    if (!hasQuery || visibleMatches.length === 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setActiveResult((current) => (current + (event.key === "ArrowDown" ? 1 : -1) + visibleMatches.length) % visibleMatches.length);
    } else if (event.key === "Enter" && visibleMatches[activeResult]) {
      event.preventDefault();
      selectSearchResult(visibleMatches[activeResult]);
    }
  }

  function chooseSort(key: SortKey) {
    setSort((current) => current.key === key ? { key, direction: current.direction === "ascending" ? "descending" : "ascending" } : { key, direction: "ascending" });
  }

  return <div className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-3"><h2 className="text-base font-medium text-foreground">Hours</h2><div className="relative inline-grid grid-cols-2 rounded-lg border border-border bg-muted/40 p-[3px]"><span aria-hidden="true" className="t-hours-population-indicator" style={{ transform: `translateX(${population === "students" ? 0 : 100}%)` }} />{(["students", "staff"] as const).map((next) => <button key={next} type="button" onClick={() => setPopulation(next)} aria-pressed={population === next} className={cn("relative z-[1] rounded-md px-3 py-1 text-sm capitalize transition-colors", population === next ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>{next} ({counts[next]})</button>)}</div></div>
      <ExportCsvButton rows={csvRows} filename={`asb-hours-${population}-${todayStamp()}.csv`} printHref="/admin/print" />
    </div>

    <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/20 p-3">
      <Label htmlFor="hours-roster-search" className="text-sm font-medium">Search {population}</Label>
      <div className="relative max-w-xl"><SearchIcon aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="hours-roster-search" type="search" role="combobox" aria-expanded={hasQuery} aria-autocomplete="list" aria-controls={hasQuery ? resultListId : undefined} aria-activedescendant={hasQuery && visibleMatches[activeResult] ? `${resultListId}-${activeResult}` : undefined} aria-describedby="hours-roster-search-help" placeholder="Search a name or email" value={query} onChange={(event) => { setQuery(event.target.value); setSelectedResultEmail(null); setActiveResult(0); }} onKeyDown={onSearchKeyDown} className="h-10 pr-10 pl-9" />{(query || selectedResultEmail) && <button type="button" onClick={clearSearch} aria-label="Clear roster search" className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><XIcon className="size-4" /></button>}</div>
      <p id="hours-roster-search-help" className="text-xs text-muted-foreground">Type a name or email. Use Up and Down to choose a result, Enter to expand it, or Escape to clear.</p>
      <p aria-live="polite" className="text-sm text-muted-foreground">{getResultDescription(matches.length, deferredQuery, selectedResultExists)}{hasQuery ? ` for “${deferredQuery.trim()}”` : ""}.{selectedResultExists ? " Clear search to show every match." : ""}</p>
      {hasQuery && visibleMatches.length > 0 && <ul id={resultListId} role="listbox" aria-label="Roster search results" className="max-w-xl overflow-hidden rounded-lg border border-border bg-background shadow-sm">{visibleMatches.map((match, index) => <li key={match.item.email} id={`${resultListId}-${index}`} role="option" aria-selected={activeResult === index}><button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => selectSearchResult(match)} className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none", activeResult === index && "bg-muted")}><span className="min-w-0"><span className="block truncate font-medium">{highlightText(match.item.displayLabel, query)}</span><span className="block truncate text-xs text-muted-foreground">{highlightText(match.item.email, query)}</span></span><span className="shrink-0 text-xs text-muted-foreground">{match.rank === 3 ? "Close match" : "Open"}</span></button></li>)}</ul>}
    </div>

    {selectedStudents.length > 0 && <SelectionBar summary={summary} failed={liveFailed} onClear={() => { setSelected(new Set()); setFailed([]); }} onAdjust={() => setBulkDialogOpen(true)} onMarkSlips={population === "students" ? markSlips : undefined} slipPending={slipPending} />}

    {shownPopulation.length === 0 ? <EmptyRoster population={population} /> : rows.length === 0 ? <NoSearchResults query={deferredQuery} onClear={clearSearch} /> : <><div className="hidden overflow-hidden rounded-xl ring-1 ring-foreground/10 md:block"><Table><TableHeader><TableRow className="bg-muted/40"><TableHead className="w-8"><Checkbox checked={allShownSelected} indeterminate={!allShownSelected && someShownSelected} onCheckedChange={toggleSelectAll} aria-label={`Select all visible ${population}`} /></TableHead><TableHead className="w-10"><span className="sr-only">Expand hours history</span></TableHead><SortableHead label="Name" column="name" sort={sort} onSort={chooseSort} /><SortableHead label="Email" column="email" sort={sort} onSort={chooseSort} /><SortableHead label="Grade" column="grade" sort={sort} onSort={chooseSort} /><TableHead>Slip</TableHead><SortableHead label="Total hours" column="total" sort={sort} onSort={chooseSort} className="text-right" /></TableRow></TableHeader><TableBody>{rows.map((match) => <DesktopRosterRows key={match.item.email} match={match} query={query} open={expanded.has(match.item.email)} onToggle={() => toggle(match.item.email)} selected={selected.has(match.item.email)} onToggleSelect={() => toggleSelect(match.item.email)} onSlip={setSlip} />)}</TableBody></Table></div><div className="flex flex-col border-t border-border md:hidden"><label className="flex min-h-11 items-center gap-0 border-b border-border text-sm font-medium"><span className="flex w-11 shrink-0 items-center justify-center"><Checkbox checked={allShownSelected} indeterminate={!allShownSelected && someShownSelected} onCheckedChange={toggleSelectAll} aria-label={`Select all visible ${population}`} /></span>Select all {rows.length} shown</label>{rows.map((match) => <MobileRosterCard key={match.item.email} match={match} query={query} open={expanded.has(match.item.email)} onToggle={() => toggle(match.item.email)} selected={selected.has(match.item.email)} onToggleSelect={() => toggleSelect(match.item.email)} onSlip={setSlip} />)}</div></>}
    <BulkAdjustDialog students={selectedStudents} hiddenCount={summary.hidden} open={bulkDialogOpen} onOpenChange={setBulkDialogOpen} onDone={(next) => { setFailed(next); setSelected(selectionAfterBulk(next)); }} />
  </div>;
}
