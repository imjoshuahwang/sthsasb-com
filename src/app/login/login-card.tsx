"use client";

import dynamic from "next/dynamic";
import { useActionState, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import Link from "next/link";
import { ADVISOR_LABEL_CAP } from "@/lib/copy";
import { useShake } from "@/lib/use-shake";
import { register, signIn, type AuthActionState } from "./actions";

// The sign-in tab is the initial view. Keep the multi-step student-onboarding
// controls (select/popover primitives and officer flow) out of that first
// client chunk; they load only after someone selects Create account.
const RegisterWizard = dynamic(
  () => import("./register-wizard").then((module) => module.RegisterWizard),
  { loading: () => <p className="py-4 text-center text-sm text-muted-foreground">Loading registration…</p> },
);

/** Replays the .t-shake animation on the form when the action returns an
 *  error; the message itself renders inline via FormErrorSummary (#342). */
export function useErrorShake(state: AuthActionState, shake?: () => void) {
  useEffect(() => {
    if (state?.error) shake?.();
  }, [state, shake]);
}

const toggleLink = "label hit focus-ring transition-ui self-start text-muted-foreground hover:text-foreground";

function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, undefined);
  const { ref, shake } = useShake<HTMLFormElement>();
  useErrorShake(state, shake);

  return (
    <form ref={ref} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signin-email">School email</Label>
        <Input id="signin-email" name="email" type="email" autoComplete="email" required placeholder="you@students.esuhsd.org" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signin-password">Password</Label>
        <Input id="signin-password" name="password" type="password" autoComplete="current-password" required />
      </div>
      <FormErrorSummary id="signin-error" error={state?.error ?? null} />
      <Button type="submit" loading={pending} className="mt-1">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
      <p className="text-xs text-muted-foreground">
        <Link href="/login/reset" className="underline underline-offset-2">Forgot password?</Link>{" "}
        {ADVISOR_LABEL_CAP} can also reset it in the ASB room.
      </p>
    </form>
  );
}

function StaffRegisterForm({ next, onBack }: { next: string; onBack: () => void }) {
  const [state, action, pending] = useActionState(register, undefined);
  const { ref, shake } = useShake<HTMLFormElement>();
  useErrorShake(state, shake);

  return (
    <form ref={ref} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="register-name">Full name</Label>
        <Input id="register-name" name="name" autoComplete="name" required minLength={2} maxLength={80} placeholder="Alex Tran" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="register-email">School email</Label>
        <Input id="register-email" name="email" type="email" autoComplete="email" required placeholder="you@esuhsd.org" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="register-password">Password</Label>
        <Input id="register-password" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="register-invite">Staff invite code</Label>
        <Input id="register-invite" name="inviteCode" type="password" placeholder="Invite code" />
      </div>
      <FormErrorSummary id="register-error" error={state?.error ?? null} />
      <Button type="submit" loading={pending} className="mt-1">
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <button
        type="button"
        onClick={onBack}
        className={toggleLink}
      >
        Student? Back to student sign-up
      </button>
    </form>
  );
}

function RegisterForm({ next, studentDomain }: { next: string; studentDomain: string }) {
  const [showStaff, setShowStaff] = useState(false);

  return showStaff
    ? <StaffRegisterForm next={next} onBack={() => setShowStaff(false)} />
    : <RegisterWizard next={next} studentDomain={studentDomain} onStaffClick={() => setShowStaff(true)} />;
}

export function LoginCard({ next, studentDomain }: { next: string; studentDomain: string }) {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const signingIn = mode === "signin";

  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-2xl">{signingIn ? "Sign in" : "Create account"}</h2>
      {signingIn ? <SignInForm next={next} /> : <RegisterForm next={next} studentDomain={studentDomain} />}
      <button type="button" onClick={() => setMode(signingIn ? "register" : "signin")} className={toggleLink}>
        {signingIn ? "New here? Create an account" : "Already have an account? Sign in"}
      </button>
    </div>
  );
}
