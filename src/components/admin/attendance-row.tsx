"use client";

import { useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { CheckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { setAttendanceAction } from "@/app/admin/signups/actions";
import { RemoveSignupDialog } from "@/components/admin/remove-signup-dialog";
import { useAdminAction, type ActionFeedback } from "@/lib/hooks/use-admin-action";
import type { ResolvedSignup } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 44px minimum tap target on every width: staff take attendance on phones. */
export const ATTENDANCE_BUTTON_CLASS = "min-h-11 min-w-11 px-3 text-sm";

export type AttendanceTone = "idle" | "saving" | "success" | "error";

export function attendanceGate(input: {
  slot: ResolvedSignup["slot"];
  attended: boolean | null;
  demoMode: boolean;
  pending: boolean;
}): { disabled: boolean; reason?: string } {
  // A waitlisted student never worked the shift, so awarding hours is always a
  // mistake. An already-ticked box stays clickable so a past mistake can be undone.
  if (input.slot === "waitlist" && !input.attended) {
    return {
      disabled: true,
      reason: "Waitlisted — move them into a confirmed spot before marking attendance",
    };
  }
  return { disabled: input.demoMode || input.pending };
}

export function attendanceTone(feedback: ActionFeedback | null, pending: boolean): AttendanceTone {
  if (pending) return "saving";
  return feedback ? feedback.tone : "idle";
}

const TONE_TEXT: Record<AttendanceTone, string> = {
  idle: "text-muted-foreground",
  saving: "text-muted-foreground",
  success: "text-forest",
  error: "text-destructive",
};

/**
 * One signup. Stacked on a phone (name, email, time, then a full-width 44px
 * attendance button and Remove); a single grid line from `sm` up.
 */
export function AttendanceRow({
  signup,
  hoursValue,
  showPosition,
  demoMode,
}: {
  signup: ResolvedSignup;
  hoursValue: number;
  showPosition: boolean;
  demoMode: boolean;
}) {
  const { pending, run, feedback } = useAdminAction();
  const [confirming, setConfirming] = useState(false);
  const attended = !!signup.attended;
  const gate = attendanceGate({ slot: signup.slot, attended: signup.attended, demoMode, pending });
  const tone = attendanceTone(feedback, pending);

  function save(next: boolean) {
    const message = next
      ? `${signup.studentName} attended — +${hoursValue}h awarded.`
      : `${signup.studentName} marked not attended.`;
    void run(() => setAttendanceAction(signup.id, next), message).then((result) => {
      if (result.ok) toast.success(message);
      else toast.error(result.error);
    });
  }

  function request() {
    if (attended) save(false);
    else setConfirming(true);
  }

  return (
    <li
      className={cn(
        "grid gap-3 px-3 py-3 transition-colors",
        "sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1.4fr)_auto_auto] sm:items-center",
        tone === "success" && "bg-muted",
        pending && "opacity-60",
      )}
    >
      <div className="min-w-0">
        <p className="truncate font-medium">
          {showPosition && <Badge variant="secondary" className="mr-2">#{signup.position}</Badge>}
          {signup.studentName}
        </p>
        <p className="truncate text-xs text-muted-foreground sm:hidden">
          {signup.studentEmail} · {format(new Date(signup.createdAt), "MMM d, h:mm a")}
        </p>
      </div>
      <div className="hidden min-w-0 text-sm text-muted-foreground sm:block">
        <p className="truncate">{signup.studentEmail}</p>
        <p className="text-xs">{format(new Date(signup.createdAt), "MMM d, h:mm a")}</p>
      </div>
      <div className="flex flex-col gap-1">
        <Button
          type="button"
          variant={attended ? "default" : "outline"}
          aria-pressed={attended}
          className={cn(ATTENDANCE_BUTTON_CLASS, "w-full sm:w-auto")}
          disabled={gate.disabled}
          title={gate.reason}
          onClick={request}
        >
          {attended && <CheckIcon aria-hidden />}
          {attended ? "Attended" : "Mark attended"}
        </Button>
      </div>
      <div className="flex items-center sm:justify-end">
        {demoMode ? (
          <span className="text-xs text-muted-foreground">Demo record</span>
        ) : (
          <RemoveSignupDialog signupId={signup.id} studentName={signup.studentName} />
        )}
      </div>
      {confirming && (
        <div className="flex flex-wrap items-center gap-2 text-sm sm:col-span-full">
          <span className="font-medium">Mark attended and award {hoursValue}h?</span>
          <Button
            className="min-h-11 sm:min-h-8"
            disabled={pending}
            onClick={() => { setConfirming(false); save(true); }}
          >
            Confirm
          </Button>
          <Button variant="outline" className="min-h-11 sm:min-h-8" disabled={pending} onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      )}
      <p
        className={cn("min-h-4 text-xs sm:col-span-full", TONE_TEXT[tone], !(feedback || pending) && "hidden")}
        role="status"
        aria-live="polite"
      >
        {pending ? (attended ? "Saving attendance…" : `Saving attendance and awarding ${hoursValue} hours…`) : feedback?.message}
      </p>
    </li>
  );
}
