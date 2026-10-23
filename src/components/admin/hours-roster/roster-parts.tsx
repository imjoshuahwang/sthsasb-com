"use client";

import { useState } from "react";
import { toast } from "sonner";
import { ChevronDownIcon, ChevronRightIcon, ChevronUpIcon } from "lucide-react";
import { TableCell, TableHead, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { GradePicker } from "@/components/admin/grade-picker";
import { StudentHoursDetail } from "@/components/admin/student-hours-detail";
import { cn } from "@/lib/utils";
import { setPermissionSlipAction } from "@/app/admin/students/slip-actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import type { StudentHoursRow } from "@/components/admin/student-hours-types";
import type { Population, RosterRow, SortDirection, SortKey } from "./model";

/** On file / missing; one tap flips it. */
export function SlipChip({ student, onChange }: { student: StudentHoursRow; onChange: (email: string, onFile: boolean) => void }) {
  const { pending, run } = useAdminAction();
  async function flip() {
    const next = !student.slipOnFile;
    const result = await run(() => setPermissionSlipAction({ email: student.email, onFile: next }));
    if (!result.ok) { toast.error(result.error); return; }
    onChange(student.email, next);
  }
  return <button type="button" onClick={flip} disabled={pending} aria-label={`Permission slip for ${student.displayLabel}: ${student.slipOnFile ? "on file" : "missing"}. Tap to change.`} className="inline-flex min-h-8 items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"><Badge variant={student.slipOnFile ? "secondary" : "outline"} className={cn(student.slipOnFile ? "t-status-success" : "text-muted-foreground")}>{student.slipOnFile ? "Slip on file" : "Slip missing"}</Badge></button>;
}

export function highlightText(value: string, query: string) {
  const tokens = query.trim().toLocaleLowerCase().split(/[\s@._+-]+/).filter((token) => token.length > 1);
  if (tokens.length === 0) return value;
  const escaped = tokens.map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const expression = new RegExp(`(${escaped.join("|")})`, "ig");
  return value.split(expression).map((part, index) => tokens.includes(part.toLocaleLowerCase())
    ? <mark key={`${part}-${index}`} className="rounded-sm bg-primary/15 px-0.5 text-inherit">{part}</mark>
    : part);
}

export function SortableHead({ label, column, sort, onSort, className }: { label: string; column: SortKey; sort: { key: SortKey; direction: SortDirection }; onSort: (column: SortKey) => void; className?: string }) {
  const active = sort.key === column;
  return <TableHead aria-sort={active ? sort.direction : "none"} className={className}><button type="button" onClick={() => onSort(column)} className="inline-flex min-h-8 items-center gap-1 rounded px-1 -mx-1 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{label}{active ? sort.direction === "ascending" ? <ChevronUpIcon aria-hidden="true" className="size-3.5" /> : <ChevronDownIcon aria-hidden="true" className="size-3.5" /> : <span aria-hidden="true" className="text-muted-foreground">↕</span>}<span className="sr-only">{active ? `, ${sort.direction}; activate to reverse` : ", activate to sort ascending"}</span></button></TableHead>;
}

export function DesktopRosterRows({ match, query, open, onToggle, selected, onToggleSelect, onSlip }: { match: RosterRow; query: string; open: boolean; onToggle: () => void; selected: boolean; onToggleSelect: () => void; onSlip: (email: string, onFile: boolean) => void }) {
  const student = match.item;
  const [totalUpdated, setTotalUpdated] = useState(false);
  function markTotalUpdated() { setTotalUpdated(true); window.setTimeout(() => setTotalUpdated(false), 500); }
  return <><TableRow id={`roster-row-${encodeURIComponent(student.email)}`} className={cn("cursor-pointer", selected && "bg-primary/10 hover:bg-primary/15", selectedResultClass(match, open))} onClick={onToggle} data-state={selected ? "selected" : undefined}><TableCell onClick={(event) => event.stopPropagation()}><Checkbox checked={selected} onCheckedChange={onToggleSelect} aria-label={`Select ${student.displayLabel}`} /></TableCell><TableCell><button type="button" onClick={(event) => { event.stopPropagation(); onToggle(); }} aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${student.displayLabel} hours history`} className="flex size-8 items-center justify-center rounded hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ChevronRightIcon aria-hidden="true" className={cn("size-4 text-muted-foreground transition-transform duration-150", open && "rotate-90")} /></button></TableCell><TableCell className="font-medium">{highlightText(student.displayLabel, query)}</TableCell><TableCell className="text-muted-foreground">{highlightText(student.email, query)}</TableCell><TableCell onClick={(event) => event.stopPropagation()}>{student.isStudent ? <GradePicker email={student.email} name={student.name} gradeLevel={student.gradeLevel} /> : <span className="text-xs text-muted-foreground">Staff</span>}</TableCell><TableCell onClick={(event) => event.stopPropagation()}>{student.isStudent && <SlipChip student={student} onChange={onSlip} />}</TableCell><TableCell className="text-right"><Badge variant="secondary" className={cn("tabular-nums", totalUpdated && "t-status-success")}>{student.total}h</Badge></TableCell></TableRow>{open && <TableRow className="bg-muted/20 hover:bg-muted/20"><TableCell colSpan={7} className="whitespace-normal py-3"><div onClick={(event) => event.stopPropagation()}><StudentHoursDetail student={student} onSaved={markTotalUpdated} /></div></TableCell></TableRow>}</>;
}


export function MobileRosterCard({ match, query, open, onToggle, selected, onToggleSelect, onSlip }: { match: RosterRow; query: string; open: boolean; onToggle: () => void; selected: boolean; onToggleSelect: () => void; onSlip: (email: string, onFile: boolean) => void }) {
  const student = match.item;
  const [totalUpdated, setTotalUpdated] = useState(false);
  function markTotalUpdated() { setTotalUpdated(true); window.setTimeout(() => setTotalUpdated(false), 500); }
  return <article id={`roster-row-${encodeURIComponent(student.email)}`} className={cn("border-b border-border", selected && "bg-primary/10", selectedResultClass(match, open))}><div className="flex min-h-11 items-stretch"><label className="flex w-11 shrink-0 items-center justify-center"><Checkbox checked={selected} onCheckedChange={onToggleSelect} aria-label={`Select ${student.displayLabel}`} /></label><button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 py-2 pr-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="min-w-0"><span className="block truncate font-medium">{highlightText(student.displayLabel, query)}</span><span className="block truncate text-sm text-muted-foreground">{highlightText(student.email, query)}</span></span><span className="flex shrink-0 items-center gap-2"><Badge variant="secondary" className={cn("tabular-nums", totalUpdated && "t-status-success")}>{student.total}h</Badge><ChevronRightIcon aria-hidden="true" className={cn("size-4 text-muted-foreground transition-transform duration-150", open && "rotate-90")} /></span></button></div>{open && <div className="flex flex-col gap-3 pb-3 pl-2"><div className="flex flex-wrap items-center gap-3"><p className="text-sm text-muted-foreground">Grade: {student.gradeLevel ?? "No grade"}</p>{student.isStudent && <SlipChip student={student} onChange={onSlip} />}</div><StudentHoursDetail student={student} onSaved={markTotalUpdated} /></div>}</article>;
}


function selectedResultClass(match: RosterRow, open: boolean) { return match.rank === 0 && open ? "ring-1 ring-primary/30" : ""; }
export function EmptyRoster({ population }: { population: Population }) { return <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center"><p className="font-medium">No {population === "students" ? "students" : "staff accounts"} yet.</p><p className="mt-1 text-sm text-muted-foreground">People will appear here after they have an ASB account, signup, or hours entry.</p></div>; }
export function NoSearchResults({ query, onClear }: { query: string; onClear: () => void }) { return <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center"><p className="font-medium">No roster matches for “{query.trim()}”.</p><p className="mt-1 text-sm text-muted-foreground">Try a different spelling or search by email.</p><Button variant="outline" size="sm" className="mt-3" onClick={onClear}>Clear search</Button></div>; }
