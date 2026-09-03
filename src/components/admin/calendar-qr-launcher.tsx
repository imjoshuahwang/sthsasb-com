"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { QrCodeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

// qrcode.react is only useful after an advisor asks to print a poster. Keep
// that canvas renderer and the dialog primitives out of the calendar's first
// client payload; this client-side boundary is required for `ssr: false` to
// create an on-demand chunk in the App Router.
const CalendarQrDialog = dynamic(
  () => import("./calendar-qr-dialog").then((m) => m.CalendarQrDialog),
  {
    ssr: false,
    loading: () => null,
  },
);

export function CalendarQrLauncher() {
  const [open, setOpen] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);

  return (
    <>
      <Button
        size="sm"
        variant="outline"
        disabled={open}
        onClick={() => {
          setHasOpened(true);
          setOpen(true);
        }}
      >
        <QrCodeIcon />
        {open ? "Opening QR…" : "Calendar QR"}
      </Button>
      {/* Keep the dialog mounted after its first visit so closing still uses
          the dialog primitive's normal exit behavior; only its first mount
          pulls the QR canvas chunk. */}
      {hasOpened ? <CalendarQrDialog open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
