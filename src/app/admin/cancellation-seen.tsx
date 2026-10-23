"use client";

import { useEffect } from "react";
import { markCancellationsSeen } from "./cancellation-actions";

export function CancellationSeen({ at }: { at: string }) {
  useEffect(() => { void markCancellationsSeen(at); }, [at]);
  return null;
}
