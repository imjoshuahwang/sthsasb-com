"use client";

import { format } from "date-fns";
import { CheckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { RemoveSignupDialog } from "@/components/admin/remove-signup-dialog";
import type { ActionFeedback } from "@/lib/hooks/use-admin-action";
import type { ResolvedSignup } from "@/lib/types";
import { cn } from "@/lib/utils";

/** 44px minimum tap target on every width: staff take attendance on phones. */
export const ATTENDANCE_BUTTON_CLASS = "min-h-11 min-w-11 px-3 text-sm";

export type AttendanceTone = "idle" | "saving" | "success" | "error";

export function attendanceGate(input: {
  slot: ResolvedSignup["slot"];
  attended: boolean | null;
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
  return { disabled: input.pending };
}

export function attendanceTone(feedback: ActionFeedback | null, pending: boolean): AttendanceTone {
  if (pending) return "saving";
  return feedback ? feedback.tone : "idle";
}


/**
 * One signup. Stacked on a phone (name, email, time, then a full-width 44px
 * attendance button and Remove); a single grid line from `sm` up.
 */
export function AttendanceRow({
  signup,
  showPosition,
  pending,
  onMark,
}: {
  signup: ResolvedSignup;
  showPosition: boolean;
  pending: boolean;
  /** One tap, no confirm: the parent applies it and offers an undo toast. */
  onMark: (signup: ResolvedSignup, next: boolean) => void;
}) {
  const attended = !!signup.attended;
  const gate = attendanceGate({ slot: signup.slot, attended: signup.attended, pending });
  const tone = attendanceTone(null, pending);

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
          onClick={() => onMark(signup, !attended)}
        >
          {attended && <CheckIcon aria-hidden />}
          {attended ? "Attended" : "Mark attended"}
        </Button>
      </div>
      <div className="flex items-center sm:justify-end">
        <RemoveSignupDialog signupId={signup.id} studentName={signup.studentName} />
      </div>
    </li>
  );
}
