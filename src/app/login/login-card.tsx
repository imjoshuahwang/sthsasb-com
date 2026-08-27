"use client";

// One screen, two paths. First choice is big and obvious ("I'm a student" /
// "I'm staff"); picking one swaps in a short form with a back link. Kept as
// a single component (rather than tabs) so a phone screen only ever shows
// one job at a time.

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { staffLoginAction, studentLoginAction } from "./actions";

type Mode = "choose" | "student" | "staff";

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-fit text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      ← Back
    </button>
  );
}

export function LoginCard({ returnTo }: { returnTo: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("choose");
  const [submitting, setSubmitting] = useState(false);

  const [studentEmail, setStudentEmail] = useState("");
  const [studentPassword, setStudentPassword] = useState("");

  const [staffName, setStaffName] = useState("");
  const [staffEmail, setStaffEmail] = useState("");
  const [staffCode, setStaffCode] = useState("");

  async function handleStudentSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await studentLoginAction({
        email: studentEmail,
        password: studentPassword,
        next: returnTo,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.push(result.data.redirectTo);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStaffSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await staffLoginAction({
        name: staffName,
        email: staffEmail,
        code: staffCode,
        next: returnTo,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.push(result.data.redirectTo);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  if (mode === "choose") {
    return (
      <div className="flex flex-col gap-3">
        <Button
          size="lg"
          className="h-14 w-full text-base"
          onClick={() => setMode("student")}
        >
          I&apos;m a student
        </Button>
        <Button
          size="lg"
          variant="outline"
          className="h-14 w-full text-base"
          onClick={() => setMode("staff")}
        >
          I&apos;m staff
        </Button>
      </div>
    );
  }

  if (mode === "student") {
    return (
      <div className="flex flex-col gap-4">
        <BackButton onClick={() => setMode("choose")} />
        <form onSubmit={handleStudentSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="student-email">School email</Label>
            <Input
              id="student-email"
              type="email"
              inputMode="email"
              autoComplete="username"
              value={studentEmail}
              onChange={(e) => setStudentEmail(e.target.value)}
              placeholder="you@students.esuhsd.org"
              required
              className="h-11 text-base"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="student-password">Password</Label>
            <Input
              id="student-password"
              type="password"
              autoComplete="current-password"
              value={studentPassword}
              onChange={(e) => setStudentPassword(e.target.value)}
              required
              className="h-11 text-base"
            />
          </div>
          <Button type="submit" size="lg" disabled={submitting} className="mt-1 h-11 text-base">
            {submitting ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        <div className="flex flex-col items-center gap-1.5 text-sm">
          <Link href="/signup" className="text-primary hover:underline">
            Create an account
          </Link>
          <Link href="/forgot" className="text-muted-foreground hover:text-foreground hover:underline">
            Forgot my password
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <BackButton onClick={() => setMode("choose")} />
      <form onSubmit={handleStaffSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="staff-name">Full name</Label>
          <Input
            id="staff-name"
            autoComplete="name"
            value={staffName}
            onChange={(e) => setStaffName(e.target.value)}
            placeholder="Mac Pham"
            required
            minLength={2}
            className="h-11 text-base"
          />
          <p className="text-xs text-muted-foreground">Only used the first time you sign in.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="staff-email">School email</Label>
          <Input
            id="staff-email"
            type="email"
            inputMode="email"
            autoComplete="username"
            value={staffEmail}
            onChange={(e) => setStaffEmail(e.target.value)}
            placeholder="you@esuhsd.org"
            required
            className="h-11 text-base"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="staff-code">Staff code</Label>
          <Input
            id="staff-code"
            inputMode="numeric"
            autoComplete="off"
            value={staffCode}
            onChange={(e) => setStaffCode(e.target.value)}
            required
            className="h-11 text-base"
          />
        </div>
        <Button type="submit" size="lg" disabled={submitting} className="mt-1 h-11 text-base">
          {submitting ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
