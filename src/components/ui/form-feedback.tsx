"use client";

import { useEffect, useRef } from "react";
import { AlertCircleIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** A small, opt-in form primitive. It deliberately owns no global motion;
 * the data hook is consumed by the shared motion foundation when present. */
export function FormErrorSummary({
  error,
  id,
  className,
  focusOnError = true,
}: {
  error: string | null;
  id: string;
  className?: string;
  focusOnError?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error && focusOnError) ref.current?.focus();
  }, [error, focusOnError]);

  if (!error) return null;

  return (
    <div
      ref={ref}
      id={id}
      tabIndex={-1}
      role="alert"
      data-motion="inline-error"
      className={cn(
        "t-form-inline-error flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
        className,
      )}
    >
      <AlertCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{error}</span>
    </div>
  );
}
