"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Semester } from "@/lib/semester";

/**
 * Shared semester dropdown for every hours-scoped admin view (Dashboard,
 * Hours, Roster). Hours don't carry over between semesters, so every number
 * on these pages is only ever true for whichever semester is selected here —
 * changing it just changes the URL's `?sem=` param and the server re-fetches.
 */
export function SemesterPicker({
  semesters,
  selected,
}: {
  semesters: Semester[];
  selected: Semester;
}) {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <Select
      value={selected.id}
      onValueChange={(id) => router.push(`${pathname}?sem=${id}`)}
    >
      <SelectTrigger className="w-44" aria-label="Choose a semester">
        <SelectValue>{selected.label}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {semesters.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
