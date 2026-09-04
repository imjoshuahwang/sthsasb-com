"use client";

import { useState } from "react";

type AuditTimestamp = { relative: string; exact: string };

/**
 * This formatter deliberately receives a timezone rather than reading the
 * server's process zone. DashboardAuditTime only calls it after hydration,
 * with the viewer browser's resolved timezone.
 */
export function formatAuditTimestamp(
  at: string,
  now = new Date(),
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): AuditTimestamp {
  const date = new Date(at);
  const seconds = Math.round((date.getTime() - now.getTime()) / 1_000);
  const [unit, size] = Math.abs(seconds) >= 86_400
    ? ["day", 86_400] as const
    : Math.abs(seconds) >= 3_600
      ? ["hour", 3_600] as const
      : Math.abs(seconds) >= 60
        ? ["minute", 60] as const
        : ["second", 1] as const;
  const relative = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" })
    .format(Math.round(seconds / size), unit);
  const exact = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(date);

  return { relative, exact };
}

/**
 * The dashboard shell is server-rendered for cached reads. Keeping this tiny
 * leaf client-only makes its visible relative time and exact tooltip belong to
 * the browser's local timezone, not the server process timezone.
 */
export function DashboardAuditTime({ at }: { at: string }) {
  const [timestamp] = useState<AuditTimestamp | null>(() => {
    if (typeof window === "undefined") return null;
    const viewerZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return formatAuditTimestamp(at, new Date(), viewerZone);
  });

  const relative = timestamp?.relative ?? "Loading local time…";
  const exact = timestamp?.exact ?? "Exact local time will appear after this page finishes loading.";
  return (
    <time
      dateTime={at}
      title={exact}
      aria-label={`${relative}; exact local time ${exact}`}
      suppressHydrationWarning
      className="t-dashboard-local-time col-start-2 min-w-28 cursor-help text-xs text-muted-foreground sm:col-start-3 sm:whitespace-nowrap"
    >
      {relative}
    </time>
  );
}
