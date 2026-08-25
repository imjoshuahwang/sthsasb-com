"use client";

import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadCsv } from "@/components/admin/csv";

export function ExportCsvButton({
  rows,
  filename,
  label = "Export CSV",
}: {
  rows: Record<string, unknown>[];
  filename: string;
  label?: string;
}) {
  return (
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
}
