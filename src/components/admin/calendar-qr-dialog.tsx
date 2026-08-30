"use client";

// A real ask from Mr. Pham (the ASB advisor this app is built for): a QR
// code he can print and post around campus that links straight to the
// public calendar. The public opportunities feed lives at "/" (see
// StudentShell — several student routes, including this one, are reachable
// signed out), not /admin/calendar, which is staff-only and would just
// bounce a scanning student to /login.

import { useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { DownloadIcon, PrinterIcon, QrCodeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function CalendarQrDialog() {
  const [open, setOpen] = useState(false);
  // Computed on open, not at module scope — window.location isn't available
  // during SSR, and the origin can differ (localhost, a preview deploy,
  // production) so this always reflects the URL actually being served.
  const [url, setUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    // Prefer the configured public URL over window.location.origin — the
    // origin this dialog is opened from can be a preview deploy or an admin
    // sitting on a different domain than the one printed on the poster.
    if (next) {
      const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
      setUrl(`${configured || window.location.origin}/`);
    }
  }

  function download() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = "sths-asb-calendar-qr.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  // A window.open() popup is unreliable: popup blockers kill it silently
  // (no error, no window — exactly the "nothing happens" this was filed
  // for), and even when it opens, calling print() before the <img> decodes
  // commonly yields a blank page. Printing the current document instead
  // sidesteps both — a print-only node below is the only thing left visible
  // when the browser's print CSS kicks in.
  function print() {
    window.print();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button size="sm" variant="outline" />}>
        <QrCodeIcon />
        Calendar QR
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Calendar QR code</DialogTitle>
          <DialogDescription>
            Post this around campus — scanning it opens the public opportunities calendar, no sign-in required.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-3 rounded-lg bg-muted/40 p-6 ring-1 ring-border">
          {url ? (
            <div className="rounded-lg bg-white p-3 ring-1 ring-foreground/10">
              <QRCodeCanvas ref={canvasRef} value={url} size={200} level="M" marginSize={0} />
            </div>
          ) : (
            <div className="size-[200px] animate-pulse rounded-lg bg-foreground/5" />
          )}
          <p className="max-w-[240px] truncate text-center font-mono text-xs text-muted-foreground">
            {url ?? "Generating…"}
          </p>
        </div>

        <DialogFooter className="sm:justify-center">
          <Button variant="outline" onClick={download} disabled={!url}>
            <DownloadIcon />
            Download PNG
          </Button>
          <Button onClick={print} disabled={!url}>
            <PrinterIcon />
            Print
          </Button>
        </DialogFooter>
      </DialogContent>

      {url && (
        // Off-screen on normal display; the @media print block below hides
        // everything else and un-hides just this subtree, so printing the
        // whole document effectively prints only the poster.
        <div
          id="calendar-qr-print"
          className="fixed left-[-9999px] top-0 flex flex-col items-center gap-4"
        >
          <QRCodeCanvas value={url} size={320} level="M" marginSize={0} />
          <p className="text-xl font-semibold">Scan for the ASB calendar</p>
          <p className="font-mono text-sm text-muted-foreground">{url}</p>
        </div>
      )}
      <style>{`
        @media print {
          body * {
            visibility: hidden;
          }
          #calendar-qr-print,
          #calendar-qr-print * {
            visibility: visible;
          }
          #calendar-qr-print {
            position: fixed;
            inset: 0;
            left: 0;
            justify-content: center;
            padding-top: 15vh;
          }
        }
      `}</style>
    </Dialog>
  );
}
