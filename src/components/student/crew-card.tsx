"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import type { MyCrew } from "@/lib/data/api/crews";
import { checkInCrewPracticeAction } from "./actions";

/** One row per crew the student is in: next practice, its spot, check in. */
export function CrewCard({ crews }: { crews: MyCrew[] }) {
  if (crews.length === 0) return null;
  return (
    <section aria-label="Your crews" className="flex flex-col divide-y divide-border border-y border-border">
      {crews.map((c) => <CrewRow key={c.crew.id} mine={c} />)}
    </section>
  );
}

function CrewRow({ mine }: { mine: MyCrew }) {
  const { crew, nextPractice, spot } = mine;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState(false);

  function checkIn() {
    if (!nextPractice) return;
    start(async () => {
      const result = await checkInCrewPracticeAction(nextPractice.opportunityId);
      if (result.ok) {
        setDone(true);
        toast.success("Checked in.");
        router.refresh();
      } else {
        toast.error(result.reason === "error" ? result.message : "Sign in to check in.");
      }
    });
  }

  return (
    <div className="flex min-h-14 items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-foreground">{crew.name}</p>
        {nextPractice ? (
          <p className="text-xs text-muted-foreground">
            {formatOpportunityWhen(nextPractice.startsAt, nextPractice.endsAt)}
            {spot ? ` · ${spot}` : ""}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">No practice scheduled</p>
        )}
      </div>
      {nextPractice ? (
        done ? (
          <Badge variant="success">Checked in</Badge>
        ) : (
          <Button size="sm" disabled={pending} onClick={checkIn}>Check in</Button>
        )
      ) : null}
    </div>
  );
}
