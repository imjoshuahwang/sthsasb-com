"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import {
  applyMapping,
  guessMapping,
  mappingKey,
  missingFields,
  parseCsv,
  ROSTER_FIELDS,
  type BadRow,
  type ParsedCsv,
  type RosterField,
  type RosterImportRow,
  type RosterMapping,
} from "@/lib/data/csv-roster";

/** Mirrors the data layer's dry-run result. */
export type RosterDiff = {
  new: RosterImportRow[];
  changed: { email: string; fields: string[] }[];
  unchanged: number;
  deactivated: string[];
  bad: BadRow[];
  hash: string;
};

export type RosterUploadProps = {
  preview: (rows: RosterImportRow[], fileName: string) => Promise<RosterDiff>;
  commit: (rows: RosterImportRow[], fileName: string, hash: string) => Promise<unknown>;
};

const LABELS: Record<RosterField, string> = {
  email: "Email",
  studentId: "Student ID",
  firstName: "First name",
  lastName: "Last name",
  fullName: "Full name (if no first/last)",
  preferredName: "Preferred name",
  gradeLevel: "Grade",
};

const STORAGE_PREFIX = "gatsby.rosterMapping.";

function loadMapping(headers: string[]): RosterMapping {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + mappingKey(headers));
    if (raw) {
      const saved = JSON.parse(raw) as Record<string, string[]>;
      // Saved by header text, so it survives column reordering.
      const mapping: RosterMapping = {};
      for (const f of ROSTER_FIELDS) {
        const name = saved[f]?.[0];
        const idx = name === undefined ? -1 : headers.findIndex((h) => h.trim().toLowerCase() === name);
        if (idx !== -1) mapping[f] = idx;
      }
      if (Object.keys(mapping).length > 0) return { ...guessMapping(headers), ...mapping };
    }
  } catch {
    // storage blocked or corrupt: fall through to the guess
  }
  return guessMapping(headers);
}

function saveMapping(headers: string[], mapping: RosterMapping) {
  try {
    const out: Record<string, string[]> = {};
    for (const f of ROSTER_FIELDS) {
      const idx = mapping[f];
      if (idx !== undefined) out[f] = [headers[idx].trim().toLowerCase()];
    }
    window.localStorage.setItem(STORAGE_PREFIX + mappingKey(headers), JSON.stringify(out));
  } catch {
    // best effort
  }
}

export function RosterUpload({ preview, commit }: RosterUploadProps) {
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<RosterMapping>({});
  const [diff, setDiff] = useState<RosterDiff | null>(null);
  const [rows, setRows] = useState<RosterImportRow[]>([]);
  const [clientBad, setClientBad] = useState<BadRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onFile(file: File | undefined) {
    setDiff(null);
    setDone(false);
    setError(null);
    if (!file) return;
    let p: ParsedCsv;
    try {
      p = parseCsv(await file.text());
    } catch {
      setParsed(null);
      setError("Could not read that file.");
      return;
    }
    if (p.headers.length === 0) {
      setParsed(null);
      setError("That file is empty.");
      return;
    }
    setFileName(file.name);
    setParsed(p);
    setMapping(loadMapping(p.headers));
  }

  function setField(field: RosterField, value: string) {
    setDiff(null);
    setMapping((m) => {
      const next = { ...m };
      if (value === "") delete next[field];
      else next[field] = Number(value);
      return next;
    });
  }

  const missing = missingFields(mapping);

  async function onPreview() {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    try {
      const applied = applyMapping(parsed, mapping);
      saveMapping(parsed.headers, mapping);
      setRows(applied.rows);
      setClientBad(applied.bad);
      setDiff(await preview(applied.rows, fileName));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onConfirm() {
    if (!diff) return;
    setBusy(true);
    setError(null);
    try {
      await commit(rows, fileName, diff.hash);
      setDone(true);
      setDiff(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  const allBad = diff ? [...clientBad, ...diff.bad].sort((a, b) => a.row - b.row) : [];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="roster-file">Roster CSV</Label>
        <Input
          id="roster-file"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
      </div>

      {parsed && (
        <div className="grid gap-3 sm:grid-cols-2">
          {ROSTER_FIELDS.map((field) => (
            <div key={field} className="flex flex-col gap-1.5">
              <Label htmlFor={`roster-map-${field}`}>{LABELS[field]}</Label>
              <select
                id={`roster-map-${field}`}
                className="h-8 rounded-lg border border-input bg-background px-2 text-sm"
                value={mapping[field] ?? ""}
                onChange={(e) => setField(field, e.target.value)}
              >
                <option value="">Not in file</option>
                {parsed.headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h || `Column ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      {parsed && missing.length > 0 && (
        <p className="text-sm text-muted-foreground">Still to map: {missing.join(", ")}.</p>
      )}

      <FormErrorSummary error={error} id="roster-upload-error" />

      {parsed && (
        <div>
          <Button type="button" disabled={busy || missing.length > 0} onClick={() => void onPreview()}>
            Preview
          </Button>
        </div>
      )}

      {diff && (
        <div className="flex flex-col gap-3 rounded-lg border p-3 text-sm">
          <p className="font-medium text-foreground">
            {diff.new.length} new, {diff.changed.length} changed, {allBad.length} bad rows
          </p>
          <p className="text-muted-foreground">
            {diff.unchanged} unchanged. {diff.deactivated.length} students missing from this file will be deactivated.
          </p>
          {allBad.length > 0 && (
            <ul className="max-h-48 overflow-auto text-muted-foreground">
              {allBad.map((b, i) => (
                <li key={i}>
                  Line {b.row}: {b.reason}
                </li>
              ))}
            </ul>
          )}
          <div>
            <Button type="button" disabled={busy} onClick={() => void onConfirm()}>
              Confirm import
            </Button>
          </div>
        </div>
      )}

      {done && <p className="text-sm text-foreground">Roster imported.</p>}
    </div>
  );
}
