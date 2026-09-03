"use client";

import dynamic from "next/dynamic";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { CardTitle } from "@/components/ui/card";
import { useShake } from "@/lib/use-shake";
import { register, signIn, type AuthActionState } from "./actions";

// The sign-in tab is the initial view. Keep the multi-step student-onboarding
// controls (select/popover primitives and officer flow) out of that first
// client chunk; they load only after someone selects Create account.
const RegisterWizard = dynamic(
  () => import("./register-wizard").then((module) => module.RegisterWizard),
  { loading: () => <p className="py-4 text-center text-sm text-muted-foreground">Loading registration…</p> },
);

/** Toasts the action error and, when a shake ref is passed, replays the
 *  .t-shake animation on the form so a bad submit gets both a message and a
 *  percussive hint. */
export function useErrorToast(state: AuthActionState, shake?: () => void) {
  useEffect(() => {
    if (state?.error) {
      toast.error(state.error);
      shake?.();
    }
  }, [state, shake]);
}

function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, undefined);
  const { ref, shake } = useShake<HTMLFormElement>();
  useErrorToast(state, shake);

  return (
    <form ref={ref} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signin-email">School email</Label>
        <Input id="signin-email" name="email" type="email" required placeholder="you@students.esuhsd.org" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signin-password">Password</Label>
        <Input id="signin-password" name="password" type="password" required />
      </div>
      <Button type="submit" loading={pending} className="mt-1">
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}

function StaffRegisterForm({ next, onBack }: { next: string; onBack: () => void }) {
  const [state, action, pending] = useActionState(register, undefined);
  const { ref, shake } = useShake<HTMLFormElement>();
  useErrorToast(state, shake);

  return (
    <form ref={ref} action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="register-name">Full name</Label>
        <Input id="register-name" name="name" required minLength={2} maxLength={80} placeholder="Alex Tran" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="register-email">School email</Label>
        <Input id="register-email" name="email" type="email" required placeholder="you@esuhsd.org" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="register-password">Password</Label>
        <Input id="register-password" name="password" type="password" required minLength={8} maxLength={128} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="register-invite">Staff invite code</Label>
        <Input id="register-invite" name="inviteCode" type="password" placeholder="Invite code" />
      </div>
      <Button type="submit" loading={pending} className="mt-1">
        {pending ? "Creating account…" : "Create account"}
      </Button>
      <button
        type="button"
        onClick={onBack}
        className="self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
      >
        Student?
      </button>
    </form>
  );
}

function RegisterForm({ next }: { next: string }) {
  const [showStaff, setShowStaff] = useState(false);

  return showStaff
    ? <StaffRegisterForm next={next} onBack={() => setShowStaff(false)} />
    : <RegisterWizard next={next} onStaffClick={() => setShowStaff(true)} />;
}

export function LoginCard({ next }: { next: string }) {
  const [tab, setTab] = useState<"signin" | "register">("signin");

  return (
    <>
      <CardTitle className="mb-4 text-center text-xl">
        {tab === "signin" ? "Sign in" : "Create account"}
      </CardTitle>
      <Tabs
        value={tab}
        onValueChange={(value) => setTab(value === "register" ? "register" : "signin")}
        className="w-full"
      >
        <TabsList animatedIndicator className="w-full">
          <TabsTrigger value="signin" className="flex-1">Sign in</TabsTrigger>
          <TabsTrigger value="register" className="flex-1">Create account</TabsTrigger>
        </TabsList>
        <TabsContent value="signin" className="pt-4">
          <SignInForm next={next} />
        </TabsContent>
        <TabsContent value="register" className="pt-4">
          <RegisterForm next={next} />
        </TabsContent>
      </Tabs>
    </>
  );
}
