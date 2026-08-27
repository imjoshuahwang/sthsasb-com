"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginCard({ returnTo }: { returnTo: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [staffStep, setStaffStep] = useState<"details" | "set" | "password">("details");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!lockedUntil) return;
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [lockedUntil]);

  function updateLockedUntil(value: string | null) {
    if (value) setNow(Date.now());
    setLockedUntil(value);
  }

  const staffEmail = email.trim().toLowerCase().endsWith("@esuhsd.org") && !email.trim().toLowerCase().endsWith("@students.esuhsd.org");
  const secondsLeft = lockedUntil ? Math.max(0, Math.ceil((new Date(lockedUntil).getTime() - now) / 1000)) : 0;
  const isLocked = secondsLeft > 0;

  async function request(url: string, body: Record<string, string>) {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { res, data: await res.json().catch(() => ({})) as Record<string, string | boolean | null> };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true); setInlineError(null);
    try {
      const { res, data } = staffEmail
        ? await request("/api/auth/staff", { action: "status", email, name })
        : await request("/api/auth/mock", { email, name });
      if (!res.ok) {
        toast.error(String(data.error ?? "Couldn't sign you in."));
        return;
      }
      if (staffEmail) {
        const nextLockedUntil = typeof data.lockedUntil === "string" ? data.lockedUntil : null;
        updateLockedUntil(nextLockedUntil);
        setStaffStep(data.hasPassword ? "password" : "set");
        return;
      }
      setOpen(false);
      router.push(returnTo);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitStaffPassword(e: FormEvent) {
    e.preventDefault();
    if (isLocked) return;
    setInlineError(null);
    if (staffStep === "set" && password !== confirmPassword) {
      setInlineError("Passwords don&rsquo;t match.");
      return;
    }
    setSubmitting(true);
    try {
      const { res, data } = await request("/api/auth/staff", { action: staffStep === "set" ? "set" : "verify", email, name, password });
      const nextLockedUntil = typeof data.lockedUntil === "string" ? data.lockedUntil : null;
      if (nextLockedUntil) updateLockedUntil(nextLockedUntil);
      if (!res.ok) { setInlineError(String(data.error ?? "Couldn't sign you in.")); return; }
      setOpen(false);
      router.push(returnTo);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  function resetStaffStep() {
    setStaffStep("details"); setPassword(""); setConfirmPassword(""); setInlineError(null); setLockedUntil(null);
  }

  return (
    <>
      <Button size="lg" className="w-full" onClick={() => setOpen(true)}>
        Sign in with your school Google account
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm your name</DialogTitle>
            <DialogDescription>
              Mock sign-in for development — real Google sign-in restricted to the school domain comes later.
            </DialogDescription>
          </DialogHeader>
          {staffStep === "details" ? <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="login-name">Full name</Label>
              <Input
                id="login-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Tran"
                required
                minLength={2}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="login-email">School email</Label>
              <Input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="atran12@students.esuhsd.org"
                required
              />
            </div>
            <Button type="submit" disabled={submitting} className="mt-1">
              {submitting ? "Signing in…" : "Continue"}
            </Button>
          </form> : <form onSubmit={submitStaffPassword} className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              {staffStep === "set" ? "Set a unique password for this staff account. It&rsquo;s remembered on this device." : "Enter the password for this staff account."}
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-password">Password</Label>
              <Input id="staff-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus />
            </div>
            {staffStep === "set" && <div className="flex flex-col gap-1.5">
              <Label htmlFor="staff-password-confirm">Confirm password</Label>
              <Input id="staff-password-confirm" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required />
            </div>}
            {staffStep === "set" && <p className="text-xs text-muted-foreground">At least 8 characters, and not only numbers. Passwords must be unique among staff.</p>}
            {isLocked && <p className="text-sm text-destructive">Try again in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}</p>}
            {inlineError && <p className="text-sm text-destructive">{inlineError}</p>}
            <Button type="submit" disabled={submitting || isLocked} className="mt-1">
              {submitting ? "Checking…" : staffStep === "set" ? "Set password and sign in" : "Sign in"}
            </Button>
            <button type="button" onClick={resetStaffStep} className="text-left text-xs text-muted-foreground underline-offset-2 hover:underline">Use a different account</button>
          </form>}
        </DialogContent>
      </Dialog>
    </>
  );
}
