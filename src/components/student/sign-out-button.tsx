"use client";

import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/app/login/actions";

/**
 * Signing out is the one destructive thing in the profile menu, so it reads as
 * destructive by default (red text on a tinted red hover) rather than sitting
 * in the menu looking like one more navigation link. Callers can still pass a
 * quieter variant where the red would be noise.
 */
export function SignOutButton({
  className,
  variant = "destructive",
}: {
  className?: string;
  variant?: "ghost" | "destructive";
}) {
  const [pending, startTransition] = useTransition();

  return (
    <Button
      variant={variant}
      size="sm"
      disabled={pending}
      onClick={() => startTransition(() => signOut())}
      className={className}
    >
      <LogOut />
      {pending ? "Signing out…" : "Sign out"}
    </Button>
  );
}
