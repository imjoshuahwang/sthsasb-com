"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signupAction } from "./actions";

export function SignupForm({ next }: { next: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // Shown when the email already has an account — a normal case here since
  // the roster is pre-seeded, not a scary error.
  const [existsHint, setExistsHint] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setExistsHint(false);
    setSubmitting(true);
    try {
      const result = await signupAction({ name, email, password, confirm, next });
      if (!result.ok) {
        toast.error(result.error);
        if (result.code === "exists") setExistsHint(true);
        return;
      }
      toast.success("Account created!");
      router.push(result.data.redirectTo);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-name">Full name</Label>
        <Input
          id="signup-name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Alex Tran"
          required
          minLength={2}
          className="h-11 text-base"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-email">School email</Label>
        <Input
          id="signup-email"
          type="email"
          inputMode="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@students.esuhsd.org"
          required
          className="h-11 text-base"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-password">Password</Label>
        <Input
          id="signup-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={8}
          className="h-11 text-base"
        />
        <p className="text-xs text-muted-foreground">At least 8 characters.</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signup-confirm">Confirm password</Label>
        <Input
          id="signup-confirm"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          minLength={8}
          className="h-11 text-base"
        />
      </div>
      <Button type="submit" size="lg" disabled={submitting} className="mt-1 h-11 text-base">
        {submitting ? "Creating account…" : "Create account"}
      </Button>
      {existsHint ? (
        <p className="text-center text-sm text-muted-foreground">
          <Link href="/login" className="text-primary hover:underline">
            Sign in
          </Link>
          {" · "}
          <Link href="/forgot" className="text-primary hover:underline">
            Forgot my password
          </Link>
        </p>
      ) : null}
    </form>
  );
}
