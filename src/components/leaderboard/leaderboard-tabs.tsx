"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type View = "students" | "teachers";

/**
 * Students and teachers earn hours on entirely different scales (a student's
 * semester goal vs. a chaperone's flat log), so one ranked list mixing both
 * always read as either "why is an adult on the student leaderboard" or
 * "where are the adults." Splitting them into a toggle keeps each list
 * legible on its own terms.
 */
export function LeaderboardTabs({ students, teachers }: { students: ReactNode; teachers: ReactNode }) {
  const [view, setView] = useState<View>("students");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-0.5 self-start rounded-lg bg-muted p-0.5">
        {(["students", "teachers"] as const).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={cn(
              "rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors",
              view === v ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {v}
          </button>
        ))}
      </div>

      {view === "students" ? students : teachers}
    </div>
  );
}
