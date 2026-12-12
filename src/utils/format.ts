import type { Provenance } from "@/types";

let currentLocale = "en-GB";
let currentCurrency = "EUR";

export function configureFormatting(locale: string, currency: string): void {
  currentLocale = locale || "en-GB";
  currentCurrency = currency || "EUR";
}

export function getCurrency(): string {
  return currentCurrency;
}

export function formatMoney(value: number | null | undefined, opts: { currency?: string; signed?: boolean; digits?: number } = {}): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const digits = opts.digits ?? (Math.abs(value) >= 1000 ? 0 : 2);
  const s = new Intl.NumberFormat(currentLocale, {
    style: "currency",
    currency: opts.currency ?? currentCurrency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
  return opts.signed && value > 0 ? `+${s}` : s;
}

export function formatNumber(value: number | null | undefined, digits = 0): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(currentLocale, { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(value);
}

/** Formats a fraction (0.25) as a percentage (25%). */
export function formatPct(value: number | null | undefined, digits = 0, signed = false): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const s = `${(value * 100).toFixed(digits)}%`;
  return signed && value > 0 ? `+${s}` : s;
}

export function formatScore(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return Math.round(value).toString();
}

export function formatHours(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours)) return "—";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${Math.round(hours)}h`;
  return `${Math.round(hours / 24)}d`;
}

export function formatAgo(ts: number | null | undefined, now = Date.now()): string {
  if (ts == null) return "—";
  const h = (now - ts) / 3_600_000;
  if (h < 0) return "just now";
  if (h < 1 / 60) return "just now";
  return `${formatHours(h)} ago`;
}

export function formatDate(ts: number | null | undefined, withTime = true): string {
  if (ts == null) return "—";
  return new Intl.DateTimeFormat(currentLocale, withTime ? { dateStyle: "medium", timeStyle: "short" } : { dateStyle: "medium" }).format(ts);
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export const PROVENANCE_LABEL: Record<Provenance, string> = {
  observed: "Observed",
  derived: "Derived from observations",
  estimated: "Model estimate",
  unavailable: "Unavailable",
};
