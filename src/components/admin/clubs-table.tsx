"use client";

import { useMemo, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, ArrowUpDownIcon, MailIcon, SearchIcon } from "lucide-react";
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
// plain <a> since ButtonPrimitive doesn't support `asChild`. Disabled (no
// href, greyed out) when the target address isn't on file — or isn't a real
// address at all, which the seeded dev data actually hits: mock.ts fills
// presidentPhone/presidentEmail with the literal placeholder string "on
// file" for every seeded club (real students' contact info deliberately
// isn't committed — see seed/clubs.ts's header comment). A naive non-empty
// check would have rendered `mailto:on file` as a "working" link.
function ContactLink({ email, label }: { email: string | null | undefined; label: string }) {
  const trimmed = email?.trim();
  if (!trimmed || !trimmed.includes("@")) {
    return (
      <span
        title={`No email on file for ${label.toLowerCase()}`}
        className={cn(buttonVariants({ variant: "outline", size: "icon-xs" }), "pointer-events-none opacity-40")}
      >
        <MailIcon />
      </span>
    );
  }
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

export function ClubsTable({ clubs }: { clubs: ClubSubmission[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("clubName");
  const [asc, setAsc] = useState(true);
  const [query, setQuery] = useState("");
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
    const q = query.trim().toLowerCase();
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
  }, [clubs, query, category]);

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
        <ExportCsvButton rows={csvRows} filename={`asb-clubs-${todayStamp()}.csv`} />
      </div>

      {/* Sticks below the site-wide NavBar (h-14, see shell/nav-bar.tsx) so
          the search box and category tabs stay visible while the table body
          scrolls past underneath, instead of scrolling away with the table
          header. */}
      <div className="sticky top-14 z-10 flex flex-col gap-3 bg-background py-2">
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

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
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
                        ClubSubmission (advisor1/advisor2 are names) — the
                        club's monitored inbox (clubEmail) is the closest
                        working "contact the advisor" address available. */}
                    <ContactLink email={c.clubEmail} label="Contact advisor" />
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
