"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import type { CheckinOutcome } from "@/lib/checkin";
import { checkInAction } from "./actions";

export function CheckinButton({ opportunityId, token }: { opportunityId: string; token: string }) {
  const [outcome, setOutcome] = useState<CheckinOutcome | null>(null);
  const [pending, start] = useTransition();

  if (outcome?.ok) {
    return (
      <p role="status" className="text-2xl font-light leading-snug text-foreground">
        {outcome.already ? "You were already checked in." : "You are checked in."}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Button
        size="lg"
        className="h-16 w-full text-lg"
        disabled={pending}
        onClick={() => start(async () => setOutcome(await checkInAction(opportunityId, token)))}
      >
        {pending ? "Checking in" : "Check in"}
      </Button>
      {outcome && !outcome.ok && <p role="alert" className="text-base text-foreground">{outcome.message}</p>}
    </div>
  );
}
