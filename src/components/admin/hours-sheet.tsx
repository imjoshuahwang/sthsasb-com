"use client";

import { useDeferredValue, useId, useMemo, useState, useTransition, type KeyboardEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDownIcon, ChevronRightIcon, ChevronUpIcon, SearchIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { bulkAdjustHoursAction } from "@/app/admin/hours/actions";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { GradePicker } from "@/components/admin/grade-picker";
import { cn } from "@/lib/utils";
import { createRosterIndex, searchRoster, visibleRosterSearchResults, type RosterSearchMatch } from "@/lib/student-search";
import { DEMO_HOURS_STUDENTS, useDemoMode } from "@/components/admin/admin-experience";
import { StudentHoursDetail } from "@/components/admin/student-hours-detail";
import type { StudentHoursRow } from "@/components/admin/student-hours-types";

type Population = "students" | "staff";
type SortKey = "name" | "email" | "grade" | "total";
type SortDirection = "ascending" | "descending";
type RosterRow = RosterSearchMatch<StudentHoursRow>;

function compareValue(row: StudentHoursRow, key: SortKey): string | number {
  if (key === "name") return row.displayLabel;
  if (key === "email") return row.email;
  if (key === "grade") return row.gradeLevel ?? -1;
  return row.total;
}

function sortRows(rows: RosterRow[], key: SortKey, direction: SortDirection, hasQuery: boolean): RosterRow[] {
  return [...rows].sort((left, right) => {
    if (hasQuery && left.rank !== right.rank) return left.rank - right.rank;
    if (hasQuery && left.distance !== right.distance) return left.distance - right.distance;
    const a = compareValue(left.item, key);
    const b = compareValue(right.item, key);
    const compared = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
    if (compared !== 0) return direction === "ascending" ? compared : -compared;
    return left.item.displayLabel.localeCompare(right.item.displayLabel) || left.item.email.localeCompare(right.item.email);
  });
}

function highlightText(value: string, query: string) {
  const tokens = query.trim().toLocaleLowerCase().split(/[\s@._+-]+/).filter((token) => token.length > 1);
  if (tokens.length === 0) return value;
  const escaped = tokens.map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const expression = new RegExp(`(${escaped.join("|")})`, "ig");
  return value.split(expression).map((part, index) => tokens.includes(part.toLocaleLowerCase())
    ? <mark key={`${part}-${index}`} className="rounded-sm bg-primary/15 px-0.5 text-inherit">{part}</mark>
    : part);
}

function getResultDescription(count: number, query: string, selected: boolean) {
  if (!query.trim()) return `${count} people`;
  return selected ? `1 selected from ${count} matches` : `${count} ${count === 1 ? "match" : "matches"}`;
}

/** Canonical staff-only roster browse surface at /admin/hours?tab=students. */
export function HoursSheet({ students }: { students: StudentHoursRow[] }) {
  const { enabled: demoMode } = useDemoMode();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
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
  const visibleStudents = demoMode ? DEMO_HOURS_STUDENTS : students;
  const shownPopulation = useMemo(() => visibleStudents.filter((student) => population === "students" ? student.isStudent : !student.isStudent), [visibleStudents, population]);
  const rosterIndex = useMemo(() => createRosterIndex(shownPopulation), [shownPopulation]);
  const matches = useMemo(() => searchRoster(rosterIndex, deferredQuery), [rosterIndex, deferredQuery]);
  const visibleMatches = useMemo(() => visibleRosterSearchResults(matches), [matches]);
  const hasQuery = deferredQuery.trim().length > 0;
  const selectedResultExists = selectedResultEmail !== null && matches.some((match) => match.item.email === selectedResultEmail);
  const rows = useMemo(() => sortRows(selectedResultExists ? matches.filter((match) => match.item.email === selectedResultEmail) : matches, sort.key, sort.direction, hasQuery), [hasQuery, matches, selectedResultEmail, selectedResultExists, sort]);
  const counts = { students: visibleStudents.filter((student) => student.isStudent).length, staff: visibleStudents.filter((student) => !student.isStudent).length };
  const allShownSelected = rows.length > 0 && rows.every(({ item }) => selected.has(item.email));
  const someShownSelected = rows.some(({ item }) => selected.has(item.email));
  const selectedStudents = shownPopulation.filter((student) => selected.has(student.email));
  const csvRows = rows.map(({ item }) => ({ name: item.displayLabel, email: item.email, grade: item.gradeLevel ?? "", totalHours: item.total }));

  function setPopulation(next: Population) {
    if (next === population) return;
    setSelected(new Set());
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
      <ExportCsvButton rows={csvRows} filename={`asb-hours-${population}-${todayStamp()}.csv`} />
    </div>

    <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/20 p-3">
      <Label htmlFor="hours-roster-search" className="text-sm font-medium">Search {population}</Label>
      <div className="relative max-w-xl"><SearchIcon aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input id="hours-roster-search" type="search" role="combobox" aria-autocomplete="list" aria-controls={hasQuery ? resultListId : undefined} aria-activedescendant={hasQuery && visibleMatches[activeResult] ? `${resultListId}-${activeResult}` : undefined} aria-describedby="hours-roster-search-help" placeholder="Search a name or email" value={query} onChange={(event) => { setQuery(event.target.value); setSelectedResultEmail(null); setActiveResult(0); }} onKeyDown={onSearchKeyDown} className="h-10 pr-10 pl-9" />{(query || selectedResultEmail) && <button type="button" onClick={clearSearch} aria-label="Clear roster search" className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><XIcon className="size-4" /></button>}</div>
      <p id="hours-roster-search-help" className="text-xs text-muted-foreground">Type a name or email. Use Up and Down to choose a result, Enter to expand it, or Escape to clear.</p>
      <p aria-live="polite" className="text-sm text-muted-foreground">{getResultDescription(matches.length, deferredQuery, selectedResultExists)}{hasQuery ? ` for “${deferredQuery.trim()}”` : ""}.{selectedResultExists ? " Clear search to show every match." : ""}</p>
      {hasQuery && visibleMatches.length > 0 && <ul id={resultListId} role="listbox" aria-label="Roster search results" className="max-w-xl overflow-hidden rounded-lg border border-border bg-background shadow-sm">{visibleMatches.map((match, index) => <li key={match.item.email} id={`${resultListId}-${index}`} role="option" aria-selected={activeResult === index}><button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => selectSearchResult(match)} className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none", activeResult === index && "bg-muted")}><span className="min-w-0"><span className="block truncate font-medium">{highlightText(match.item.displayLabel, query)}</span><span className="block truncate text-xs text-muted-foreground">{highlightText(match.item.email, query)}</span></span><span className="shrink-0 text-xs text-muted-foreground">{match.rank === 3 ? "Close match" : "Open"}</span></button></li>)}</ul>}
    </div>

    {selectedStudents.length > 0 && !demoMode &&<div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-500/10 px-3 py-2 ring-1 ring-blue-500/20"><div className="flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-400"><Badge className="bg-blue-600 text-white dark:bg-blue-500">{selectedStudents.length}</Badge> selected</div><div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear selection</Button><Button size="sm" onClick={() => setBulkDialogOpen(true)}>Adjust hours</Button></div></div>}

    {shownPopulation.length === 0 ? <EmptyRoster population={population} /> : rows.length === 0 ? <NoSearchResults query={deferredQuery} onClear={clearSearch} /> : <><div className="hidden overflow-hidden rounded-xl ring-1 ring-foreground/10 md:block"><Table><TableHeader><TableRow className="bg-muted/40"><TableHead className="w-8">{!demoMode && <Checkbox checked={allShownSelected} indeterminate={!allShownSelected && someShownSelected} onCheckedChange={toggleSelectAll} aria-label={`Select all visible ${population}`} />}</TableHead><TableHead className="w-10"><span className="sr-only">Expand hours history</span></TableHead><SortableHead label="Name" column="name" sort={sort} onSort={chooseSort} /><SortableHead label="Email" column="email" sort={sort} onSort={chooseSort} /><SortableHead label="Grade" column="grade" sort={sort} onSort={chooseSort} /><SortableHead label="Total hours" column="total" sort={sort} onSort={chooseSort} className="text-right" /></TableRow></TableHeader><TableBody>{rows.map((match) => <DesktopRosterRows key={match.item.email} match={match} query={query} open={expanded.has(match.item.email)} onToggle={() => toggle(match.item.email)} selected={selected.has(match.item.email)} onToggleSelect={() => toggleSelect(match.item.email)} demoMode={demoMode} />)}</TableBody></Table></div><div className="flex flex-col gap-2 md:hidden">{rows.map((match) => <MobileRosterCard key={match.item.email} match={match} query={query} open={expanded.has(match.item.email)} onToggle={() => toggle(match.item.email)} selected={selected.has(match.item.email)} onToggleSelect={() => toggleSelect(match.item.email)} demoMode={demoMode} />)}</div></>}
    <BulkAdjustDialog students={selectedStudents} open={bulkDialogOpen} onOpenChange={setBulkDialogOpen} onSuccess={() => setSelected(new Set())} />
  </div>;
}

function SortableHead({ label, column, sort, onSort, className }: { label: string; column: SortKey; sort: { key: SortKey; direction: SortDirection }; onSort: (column: SortKey) => void; className?: string }) {
  const active = sort.key === column;
  return <TableHead aria-sort={active ? sort.direction : "none"} className={className}><button type="button" onClick={() => onSort(column)} className="inline-flex min-h-8 items-center gap-1 rounded px-1 -mx-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{label}{active ? sort.direction === "ascending" ? <ChevronUpIcon aria-hidden="true" className="size-3.5" /> : <ChevronDownIcon aria-hidden="true" className="size-3.5" /> : <span aria-hidden="true" className="text-muted-foreground">↕</span>}<span className="sr-only">{active ? `, ${sort.direction}; activate to reverse` : ", activate to sort ascending"}</span></button></TableHead>;
}

function DesktopRosterRows({ match, query, open, onToggle, selected, onToggleSelect, demoMode }: { match: RosterRow; query: string; open: boolean; onToggle: () => void; selected: boolean; onToggleSelect: () => void; demoMode: boolean }) {
  const student = match.item;
  const [totalUpdated, setTotalUpdated] = useState(false);
  function markTotalUpdated() { setTotalUpdated(true); window.setTimeout(() => setTotalUpdated(false), 500); }
  return <><TableRow id={`roster-row-${encodeURIComponent(student.email)}`} className={cn("cursor-pointer", selected && "bg-blue-500/10 hover:bg-blue-500/15", selectedResultClass(match, open))} onClick={onToggle} aria-expanded={open} data-state={selected ? "selected" : undefined}><TableCell onClick={(event) => event.stopPropagation()}>{!demoMode && <Checkbox checked={selected} onCheckedChange={onToggleSelect} aria-label={`Select ${student.displayLabel}`} />}</TableCell><TableCell><button type="button" onClick={(event) => { event.stopPropagation(); onToggle(); }} aria-label={`${open ? "Collapse" : "Expand"} ${student.displayLabel} hours history`} className="flex size-8 items-center justify-center rounded hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronRightIcon aria-hidden="true" className={cn("size-4 text-muted-foreground transition-transform duration-150", open && "rotate-90")} /></button></TableCell><TableCell className="font-medium">{highlightText(student.displayLabel, query)}</TableCell><TableCell className="text-muted-foreground">{highlightText(student.email, query)}</TableCell><TableCell onClick={(event) => event.stopPropagation()}>{student.isStudent ? demoMode ? <span className="text-xs text-muted-foreground">Demo student</span> : <GradePicker email={student.email} name={student.name} gradeLevel={student.gradeLevel} /> : <span className="text-xs text-muted-foreground">Staff</span>}</TableCell><TableCell className="text-right"><Badge variant="secondary" className={cn("tabular-nums", totalUpdated && "t-status-success")}>{student.total}h</Badge></TableCell></TableRow>{open && <TableRow className="bg-muted/20 hover:bg-muted/20"><TableCell colSpan={6} className="whitespace-normal py-3"><div onClick={(event) => event.stopPropagation()}><StudentHoursDetail student={student} demoMode={demoMode} onSaved={markTotalUpdated} /></div></TableCell></TableRow>}</>;
}

function MobileRosterCard({ match, query, open, onToggle, selected, onToggleSelect, demoMode }: { match: RosterRow; query: string; open: boolean; onToggle: () => void; selected: boolean; onToggleSelect: () => void; demoMode: boolean }) {
  const student = match.item;
  const [totalUpdated, setTotalUpdated] = useState(false);
  function markTotalUpdated() { setTotalUpdated(true); window.setTimeout(() => setTotalUpdated(false), 500); }
  return <article id={`roster-row-${encodeURIComponent(student.email)}`} className={cn("rounded-xl border border-border bg-card p-3 shadow-sm", selected && "border-blue-500/40 bg-blue-500/5", selectedResultClass(match, open))}><div className="flex items-start gap-2">{!demoMode && <Checkbox className="mt-1" checked={selected} onCheckedChange={onToggleSelect} aria-label={`Select ${student.displayLabel}`} />}<button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-start justify-between gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="min-w-0"><span className="block truncate font-medium">{highlightText(student.displayLabel, query)}</span><span className="block truncate text-sm text-muted-foreground">{highlightText(student.email, query)}</span></span><ChevronRightIcon aria-hidden="true" className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-90")} /></button></div><dl className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 text-sm"><div><dt className="text-xs text-muted-foreground">Grade</dt><dd>{student.gradeLevel ?? "No grade"}</dd></div><div><dt className="text-xs text-muted-foreground">Total hours</dt><dd><Badge variant="secondary" className={cn("tabular-nums", totalUpdated && "t-status-success")}>{student.total}h</Badge></dd></div></dl>{open && <div className="mt-3 border-t border-border pt-3"><StudentHoursDetail student={student} demoMode={demoMode} onSaved={markTotalUpdated} /></div>}</article>;
}

function selectedResultClass(match: RosterRow, open: boolean) { return match.rank === 0 && open ? "ring-1 ring-primary/30" : ""; }
function EmptyRoster({ population }: { population: Population }) { return <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center"><p className="font-medium">No {population === "students" ? "students" : "staff accounts"} yet.</p><p className="mt-1 text-sm text-muted-foreground">People will appear here after they have an ASB account, signup, or hours entry.</p></div>; }
function NoSearchResults({ query, onClear }: { query: string; onClear: () => void }) { return <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center"><p className="font-medium">No roster matches for “{query.trim()}”.</p><p className="mt-1 text-sm text-muted-foreground">Try a different spelling or search by email.</p><Button variant="outline" size="sm" className="mt-3" onClick={onClear}>Clear search</Button></div>; }

function BulkAdjustDialog({ students, open, onOpenChange, onSuccess }: { students: StudentHoursRow[]; open: boolean; onOpenChange: (open: boolean) => void; onSuccess: () => void }) {
  const [delta, setDelta] = useState(""); const [note, setNote] = useState(""); const [pending, startTransition] = useTransition();
  function submit() { const hours = Number(delta); if (!Number.isFinite(hours) || hours === 0) { toast.error("Enter a non-zero number of hours."); return; } startTransition(async () => { const result = await bulkAdjustHoursAction(students.map((student) => ({ email: student.email, name: student.name })), hours, note); if (!result.ok) { toast.error(result.error); return; } const { successCount, failed } = result.data; if (failed.length > 0) toast.error(`${hours >= 0 ? "+" : ""}${hours}h applied to ${successCount}, ${failed.length} failed.`); else toast.success(`${hours >= 0 ? "+" : ""}${hours}h for ${successCount} student${successCount === 1 ? "" : "s"}`); setDelta(""); setNote(""); onOpenChange(false); onSuccess(); }); }
  return <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}><DialogContent><DialogHeader><DialogTitle>Adjust hours for {students.length} {students.length === 1 ? "person" : "people"}</DialogTitle><DialogDescription>Applies the same +/- adjustment and note to everyone selected.</DialogDescription></DialogHeader><div className="flex flex-col gap-3"><div className="flex max-h-28 flex-col gap-1 overflow-y-auto rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">{students.map((student) => <span key={student.email}>{student.displayLabel}</span>)}</div><div className="flex flex-col gap-1.5"><Label htmlFor="bulk-hours-delta">Hours</Label><Input id="bulk-hours-delta" type="number" step={0.5} placeholder="+/- hours" value={delta} onChange={(event) => setDelta(event.target.value)} /></div><div className="flex flex-col gap-1.5"><Label htmlFor="bulk-hours-note">Note (optional)</Label><Input id="bulk-hours-note" value={note} onChange={(event) => setNote(event.target.value)} /></div></div><DialogFooter><Button onClick={submit} disabled={pending}>{pending ? "Saving…" : `Adjust ${students.length} ${students.length === 1 ? "person" : "people"}`}</Button></DialogFooter></DialogContent></Dialog>;
}
