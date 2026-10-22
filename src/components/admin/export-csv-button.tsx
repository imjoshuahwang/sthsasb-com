"use client";

import Link from "next/link";
import { DownloadIcon, PrinterIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { downloadCsv } from "@/components/admin/csv";

export function ExportCsvButton({
  rows,
  filename,
  label = "Export CSV",
  printHref,
}: {
  rows: Record<string, unknown>[];
  filename: string;
  label?: string;
  /** Adds a Print link beside the export (the /admin/print views). */
  printHref?: string;
}) {
  const button = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => downloadCsv(filename, rows)}
      disabled={rows.length === 0}
    >
      <DownloadIcon />
      {label}
    </Button>
  );
  if (!printHref) return button;
  return (
    <div className="flex items-center gap-2">
      {button}
      <Link href={printHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
        <PrinterIcon />
        Print
      </Link>
    </div>
  );
}
