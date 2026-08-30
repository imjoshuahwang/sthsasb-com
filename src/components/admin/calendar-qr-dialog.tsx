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
    if (next) setUrl(`${window.location.origin}/`);
  }

  function download() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = "sths-asb-calendar-qr.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  // A dedicated print window instead of printing the dialog in place — the
  // backdrop, dialog chrome, and buttons would all print otherwise. Simplest
  // reliable way to get "just the QR" on paper is a blank document with only
  // the QR and a caption.
  function print() {
    const canvas = canvasRef.current;
    if (!canvas || !url) return;
    const dataUrl = canvas.toDataURL("image/png");
    const printWindow = window.open("", "_blank", "width=480,height=640");
    if (!printWindow) return;
    printWindow.document.write(`<!doctype html>
<html>
  <head>
    <title>STHS ASB calendar QR</title>
    <style>
      body { display: flex; flex-direction: column; align-items: center; justify-content: center;
             height: 100vh; margin: 0; gap: 16px; font-family: system-ui, sans-serif; text-align: center; }
      img { width: 320px; height: 320px; }
      p { margin: 0; color: #444; }
      .label { font-size: 20px; font-weight: 600; color: #111; }
      .url { font-size: 13px; font-family: ui-monospace, monospace; }
    </style>
  </head>
  <body>
    <img src="${dataUrl}" alt="QR code linking to the ASB calendar" />
    <p class="label">Scan for the ASB calendar</p>
    <p class="url">${url}</p>
  </body>
</html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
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
    </Dialog>
  );
}
