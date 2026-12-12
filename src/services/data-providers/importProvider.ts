import type { DataSourceKind } from "@/types";
import { csvToRecords } from "./csv";
import { normalizeRecord, parseTimestamp } from "./normalize";
import type { ListingProvider, ProviderResult } from "./types";

export const importProvider: ListingProvider = {
  id: "import",
  label: "File import (JSON / CSV)",
  description:
    "Import listing data you are permitted to use: exports from tools you are authorized to use, your own records, or data copied by hand. Each import is stored as a timestamped observation, so importing the same listings again later builds their history.",
  capabilities: { polling: false, fileImport: true, reportsStatus: "if-present" },
};

export type ImportFormat = "json" | "csv";

export function detectFormat(fileName: string | undefined, text: string): ImportFormat {
  if (fileName?.toLowerCase().endsWith(".csv") || fileName?.toLowerCase().endsWith(".tsv")) return "csv";
  if (fileName?.toLowerCase().endsWith(".json")) return "json";
  const t = text.trimStart();
  return t.startsWith("[") || t.startsWith("{") ? "json" : "csv";
}

/** Locate the listing array inside common JSON payload shapes. */
export function extractJsonRecords(payload: unknown): { records: unknown[]; observedAt?: number } {
  if (Array.isArray(payload)) return { records: payload };
  if (payload && typeof payload === "object") {
    const o = payload as Record<string, unknown>;
    const observedAt = parseTimestamp(o.observed_at ?? o.observedAt ?? o.exported_at ?? o.generated_at ?? o.timestamp);
    for (const key of ["listings", "items", "products", "data", "results", "catalog_items"]) {
      const v = o[key];
      if (Array.isArray(v)) return { records: v, observedAt };
      if (v && typeof v === "object" && Array.isArray((v as Record<string, unknown>).items)) {
        return { records: (v as Record<string, unknown[]>).items, observedAt };
      }
    }
    // A single listing object.
    if ("title" in o || "price" in o) return { records: [o], observedAt };
  }
  throw new Error("Could not find a list of listings in this JSON. Expected an array, or an object with a 'listings' / 'items' array.");
}

export interface ParseOptions {
  fileName?: string;
  defaultCurrency: string;
  observedAt?: number;
  source?: DataSourceKind;
  sourceLabel?: string;
  providerId?: string;
}

/** Parse + validate + normalize an import payload. Pure: does not touch the database. */
export function parseListingPayload(text: string, opts: ParseOptions): ProviderResult {
  const format = detectFormat(opts.fileName, text);
  let records: unknown[];
  let fileObservedAt: number | undefined;
  if (format === "json") {
    let payload: unknown;
    try {
      payload = JSON.parse(text);
    } catch (e) {
      throw new Error(`Invalid JSON: ${(e as Error).message}`);
    }
    const extracted = extractJsonRecords(payload);
    records = extracted.records;
    fileObservedAt = extracted.observedAt;
  } else {
    records = csvToRecords(text);
  }
  const observedAt = opts.observedAt ?? fileObservedAt ?? Date.now();
  const source: DataSourceKind = opts.source ?? (format === "json" ? "import-json" : "import-csv");
  const result: ProviderResult = { providerId: opts.providerId ?? "import", received: records.length, listings: [], rejected: [] };
  records.forEach((rec, index) => {
    const r = normalizeRecord(rec, { source, sourceLabel: opts.sourceLabel ?? opts.fileName, defaultCurrency: opts.defaultCurrency, observedAt });
    if (r.ok) result.listings.push(r.listing);
    else result.rejected.push({ index, reason: r.reason });
  });
  return result;
}
