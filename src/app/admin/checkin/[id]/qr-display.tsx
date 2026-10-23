"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { refreshDelayMs } from "@/lib/checkin/refresh-delay";
import { refreshCheckinCodeAction, type CheckinCode } from "./actions";

export function QrDisplay({ opportunityId, initial }: { opportunityId: string; initial: CheckinCode }) {
  const [code, setCode] = useState(initial);

  const [failures, setFailures] = useState(0);

  // Schedule from the server's ms-until-rotation, never this device's clock.
  useEffect(() => {
    const timer = setTimeout(async () => {
      try {
        const next = await refreshCheckinCodeAction(opportunityId);
        if (!next) throw new Error("no code");
        setFailures(0);
        setCode(next);
      } catch {
        setFailures((n) => n + 1);
      }
    }, refreshDelayMs({ refreshInMs: code.refreshInMs, failures }));
    return () => clearTimeout(timer);
  }, [code, failures, opportunityId]);

  const url = code.token
    ? `${window.location.origin}/checkin/${opportunityId}?t=${encodeURIComponent(code.token)}`
    : null;

  return (
    <div className="flex flex-col items-center gap-6 py-6 text-center">
      <h1 className="text-3xl font-light tracking-tight text-foreground">{code.title}</h1>
      {url ? (
        <div data-checkin-url={url} className="rounded-xl bg-white p-6">
          <QRCodeSVG value={url} size={640} level="M" className="h-auto w-[min(80vw,70vh)]" title="Check-in code" />
        </div>
      ) : (
        <p className="text-xl text-muted-foreground">
          {code.state === "early" ? "Check-in opens before the shift starts." : "This shift is over."}
        </p>
      )}
    </div>
  );
}
