"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownIcon, ArrowUpIcon, ArrowUpDownIcon, FileEditIcon, MailIcon, SearchIcon } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { buttonVariants } from "@/components/ui/button";
import type { ClubSubmission } from "@/lib/types";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { cn } from "@/lib/utils";

type SortKey = keyof Pick<
  ClubSubmission,
  "clubName" | "category" | "advisor1" | "presidentName" | "meetingSchedule" | "meetingLocation" | "schoolYear"
>;

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "clubName", label: "Club" },
  { key: "category", label: "Category" },
  { key: "advisor1", label: "Advisor" },
  { key: "presidentName", label: "President" },
  { key: "meetingSchedule", label: "Meeting" },
  { key: "meetingLocation", label: "Location" },
  { key: "schoolYear", label: "Year" },
];

// Small mailto icon-button, styled off the same button primitive as the rest
// of the admin shell (see src/components/ui/button.tsx) but rendered as a
// plain <a> since ButtonPrimitive doesn't support `asChild`. Renders nothing
// (not a disabled icon) when the target address isn't on file, isn't a real
// address, or fails `verified` — an icon implying "we can reach this person"
// when we can't is worse than no icon at all.
function ContactLink({
  email,
  label,
  verified = true,
}: {
  email: string | null | undefined;
  label: string;
  verified?: boolean;
}) {
  const trimmed = email?.trim();
  if (!trimmed || !trimmed.includes("@") || !verified) return null;
  return (
    <a
      href={`mailto:${trimmed}`}
      title={`${label}: ${trimmed}`}
      aria-label={label}
      className={buttonVariants({ variant: "outline", size: "icon-xs" })}
    >
      <MailIcon />
    </a>
  );
}

// clubEmail is supposed to be a shared, monitored club inbox — but several
// real submissions (see seed/clubs.ts, e.g. "Aerospace and Rocketry club")
// just put the submitting student's own personal Gmail in that field, which
// is identical to their submittedBy address. Surfacing that as a "contact"
// icon reads as a verified advisor/club channel when it's actually one
// student's personal inbox — worse than showing nothing.
function isSharedClubInbox(c: ClubSubmission) {
  const email = c.clubEmail?.trim().toLowerCase();
  if (!email) return false;
  return email !== c.submittedBy?.trim().toLowerCase() && email !== c.presidentEmail?.trim().toLowerCase();
}

export function AdminClubsTable({ clubs }: { clubs: ClubSubmission[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("clubName");
  const [asc, setAsc] = useState(true);
  const [query, setQuery] = useState("");
  // Keep the input responsive while filtering and then sorting the full club
  // table; React applies this lower-priority update as soon as typing pauses.
  const deferredQuery = useDeferredValue(query);
  const [category, setCategory] = useState<string>("all");

  // Categories present in the data, not the full CLUB_CATEGORIES taxonomy —
  // same "derive from what's actually there" pattern as AuditTable's
  // entityTypeOf filter strip, so a tab never shows up empty.
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const c of clubs) set.add(c.category || "Other");
    return Array.from(set).sort();
  }, [clubs]);

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return clubs.filter((c) => {
      if (category !== "all" && (c.category || "Other") !== category) return false;
      if (!q) return true;
      return (
        c.clubName.toLowerCase().includes(q) ||
        c.advisor1.toLowerCase().includes(q) ||
        (c.advisor2 ?? "").toLowerCase().includes(q) ||
        c.presidentName.toLowerCase().includes(q)
      );
    });
  }, [clubs, deferredQuery, category]);

  const sorted = useMemo(() => {
    const copy = [...filtered];
    copy.sort((a, b) => {
      const cmp = String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? ""));
      return asc ? cmp : -cmp;
    });
    return copy;
  }, [filtered, sortKey, asc]);

  function sortBy(key: SortKey) {
    if (key === sortKey) setAsc((a) => !a);
    else {
      setSortKey(key);
      setAsc(true);
    }
  }

  const csvRows = sorted.map((c) => ({
    club: c.clubName,
    category: c.category,
    advisor1: c.advisor1,
    advisor2: c.advisor2 ?? "",
    presidentName: c.presidentName,
    presidentPhone: c.presidentPhone,
    presidentEmail: c.presidentEmail,
    clubEmail: c.clubEmail ?? "",
    social: c.socialHandle ?? "",
    meetingSchedule: c.meetingSchedule,
    meetingLocation: c.meetingLocation,
    schoolYear: c.schoolYear,
    submittedBy: c.submittedBy,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-medium text-foreground">Clubs</h2>
        <div className="flex items-center gap-2">
          <Link
            href="/clubs/form"
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <FileEditIcon />
            Update with new paperwork
          </Link>
          <ExportCsvButton rows={csvRows} filename={`asb-clubs-${todayStamp()}.csv`} />
        </div>
      </div>

      {/* Sticks to the top of the scroll container (both shells are pure
          sidebar layouts now, no top bar) so the search box and category
          tabs stay visible while the table body scrolls past underneath,
          instead of scrolling away with the table header. */}
      <div className="sticky top-0 z-10 flex flex-col gap-3 bg-background py-2">
        <div className="relative max-w-sm">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search club, advisor, or president…"
            className="pl-8"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategory("all")}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
              category === "all"
                ? "bg-foreground text-background"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            All
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                category === cat
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Phone: one stacked hairline row per club; the table is md and up. */}
      <ul data-testid="club-stack" className="flex flex-col border-t border-border md:hidden">
        {sorted.length === 0 && (
          <li className="border-b border-border py-6 text-center text-sm text-muted-foreground">
            {clubs.length === 0 ? "No club forms submitted yet." : "No clubs match this search/filter."}
          </li>
        )}
        {sorted.map((c) => (
          <li key={c.id} className="flex flex-col gap-1 border-b border-border py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-medium text-foreground">{c.clubName}</span>
              <span className="label text-muted-foreground">{c.category || "Other"}</span>
            </div>
            <span className="text-sm text-muted-foreground">
              Advisor: {c.advisor1}
              {c.advisor2 ? `, ${c.advisor2}` : ""}
            </span>
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              President: {c.presidentName}
              <ContactLink email={c.presidentEmail} label="Contact president" />
            </span>
            <span className="text-sm text-muted-foreground">
              {c.meetingSchedule} · {c.meetingLocation}
            </span>
            <span className="text-sm text-muted-foreground">
              {c.presidentPhone} · {c.presidentEmail}
            </span>
            <span className="text-xs text-muted-foreground">{c.schoolYear}</span>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-hidden rounded-xl ring-1 ring-foreground/10 md:block">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              {COLUMNS.map((col) => (
                <TableHead key={col.key}>
                  <button
                    type="button"
                    onClick={() => sortBy(col.key)}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    {col.label}
                    {sortKey === col.key ? (
                      asc ? (
                        <ArrowUpIcon className="size-3.5" />
                      ) : (
                        <ArrowDownIcon className="size-3.5" />
                      )
                    ) : (
                      <ArrowUpDownIcon className="size-3.5 text-muted-foreground/50" />
                    )}
                  </button>
                </TableHead>
              ))}
              <TableHead>Club email</TableHead>
              <TableHead>President contact</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                  {clubs.length === 0
                    ? "No club forms submitted yet."
                    : "No clubs match this search/filter."}
                </TableCell>
              </TableRow>
            )}
            {sorted.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">{c.clubName}</TableCell>
                <TableCell className="text-muted-foreground">{c.category || "Other"}</TableCell>
                <TableCell className={cn("text-muted-foreground")}>
                  <div className="flex items-center gap-1.5">
                    <span>
                      {c.advisor1}
                      {c.advisor2 ? `, ${c.advisor2}` : ""}
                    </span>
                    {/* No dedicated advisor-email field exists on
                        ClubSubmission (advisor1/advisor2 are names) — clubEmail
                        is the club's shared inbox, not a verified advisor
                        address, so this is labeled and gated as such: never
                        shown when it's actually a student's personal address
                        that happens to be sitting in the clubEmail field (the
                        submitter's or president's own email — see
                        isSharedClubInbox below). */}
                    <ContactLink
                      email={c.clubEmail}
                      label="Contact club"
                      verified={isSharedClubInbox(c)}
                    />
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    <span>{c.presidentName}</span>
                    <ContactLink email={c.presidentEmail} label="Contact president" />
                  </div>
                </TableCell>
                <TableCell className="max-w-64 truncate text-muted-foreground" title={c.meetingSchedule}>
                  {c.meetingSchedule}
                </TableCell>
                <TableCell className="text-muted-foreground">{c.meetingLocation}</TableCell>
                <TableCell className="text-muted-foreground">{c.schoolYear}</TableCell>
                <TableCell className="text-muted-foreground">{c.clubEmail || "—"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {c.presidentPhone} · {c.presidentEmail}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
