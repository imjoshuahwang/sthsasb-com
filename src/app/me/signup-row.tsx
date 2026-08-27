"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cancelMySignup } from "@/components/student/actions";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { formatHours } from "@/lib/hours";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

export function SignupRow({ signup }: { signup: ResolvedSignup & { opportunity: Opportunity } }) {
  const [pending, startTransition] = useTransition();
  const waitlisted = signup.slot === "waitlist";

  return (
    <div className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-border sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-1 size-2 shrink-0 rounded-full" style={{ backgroundColor: signup.opportunity.color }} aria-hidden />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{signup.opportunity.title}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {formatOpportunityWhen(signup.opportunity.startsAt, signup.opportunity.endsAt)} ·{" "}
            {signup.opportunity.location} · {formatHours(signup.opportunity.hoursValue)}
          </p>
          {waitlisted && (
            <p className="mt-1 text-xs text-muted-foreground">
              You&apos;re #{signup.position} in line — if someone cancels you move up automatically and we tell you.
            </p>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span
          className={
            waitlisted
              ? "rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-inset ring-border"
              : "rounded-full bg-[#f0fdf4] px-2 py-0.5 text-[11px] font-medium text-[#15803d] ring-1 ring-inset ring-[#bbf7d0]"
          }
        >
          {waitlisted ? `Waitlist #${signup.position}` : "Confirmed"}
        </span>
        <a
          href={`/api/ics?signup=${signup.id}`}
          aria-label="Add to calendar"
          title="Add to calendar"
          className="flex size-8 items-center justify-center rounded-lg text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
        >
          <CalendarPlus className="size-3.5" />
        </a>
        <Button
          variant="outline"
          size="sm"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              const res = await cancelMySignup(signup.id, signup.opportunityId);
              if (!res.ok) toast.error(res.message);
              else toast.success(waitlisted ? "Off the waitlist." : "Signup cancelled — the spot went to whoever was next.");
            });
          }}
        >
          {pending ? "Cancelling…" : "Cancel"}
        </Button>
      </div>
    </div>
  );
}
