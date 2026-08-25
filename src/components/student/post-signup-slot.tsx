import { CheckCircle2 } from "lucide-react";
import type { ResolvedSignup } from "@/lib/types";

// TODO(telegram agent): this is a placeholder confirmation surface. Replace
// the contents of this component with the real "join the Telegram group"
// modal — keep the exported name and props stable so the callers in
// signup-button.tsx don't need to change.

export interface PostSignupSlotProps {
  signup: ResolvedSignup;
  opportunityTitle: string;
}

export function PostSignupSlot({ signup, opportunityTitle }: PostSignupSlotProps) {
  const isWaitlist = signup.slot === "waitlist";
  return (
    <div className="flex flex-col items-center gap-3 py-4 text-center">
      <CheckCircle2 className="h-10 w-10 text-primary" strokeWidth={1.5} />
      <div>
        <p className="text-base font-medium text-foreground">
          {isWaitlist ? `Waitlist #${signup.position}` : "You're in"}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{opportunityTitle}</p>
      </div>
    </div>
  );
}
