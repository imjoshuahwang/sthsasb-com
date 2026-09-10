"use client";

// Eight boxes, one digit each, so the shape of a student ID is obvious before
// anyone types — a plain text input never told you it wanted exactly 8
// digits until you got it wrong.

import { useRef } from "react";
import { cn } from "@/lib/utils";

const LENGTH = 8;

export function StudentIdInput({
  id,
  value,
  onChange,
  className,
  errorDescriptionId,
}: {
  /** Prefix for each digit's DOM id — pair a <Label htmlFor={`${id}-0`}> with it. */
  id: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  errorDescriptionId?: string;
}) {
  const inputsRef = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: LENGTH }, (_, i) => value[i] ?? "");

  function commit(index: number, digit: string) {
    const next = digits.slice();
    next[index] = digit;
    onChange(next.join(""));
  }

  function handleChange(index: number, raw: string) {
    const digit = raw.replace(/\D/g, "").slice(-1);
    commit(index, digit);
    if (digit && index < LENGTH - 1) inputsRef.current[index + 1]?.focus();
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < LENGTH - 1) {
      e.preventDefault();
      inputsRef.current[index + 1]?.focus();
    }
  }

  function handlePaste(index: number, e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted.slice(0, LENGTH));
    inputsRef.current[Math.min(pasted.length, LENGTH) - 1]?.focus();
  }

  return (
    <div role="group" aria-label="Student ID, 8 digits" className={cn("flex gap-1.5", className)}>
      {digits.map((digit, i) => (
        <input
          key={i}
          id={`${id}-${i}`}
          ref={(el) => { inputsRef.current[i] = el; }}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={1}
          value={digit}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={(e) => handlePaste(i, e)}
          aria-label={`Digit ${i + 1} of 8`}
          aria-invalid={i === 0 && !!errorDescriptionId || undefined}
          aria-describedby={i === 0 ? errorDescriptionId : undefined}
          className="h-9 w-8 rounded-lg border border-input bg-transparent text-center text-base outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
        />
      ))}
    </div>
  );
}
