/**
 * Client for the Vinted Scout browser extension (see /extension).
 *
 * The extension's bridge script posts window messages to this page:
 *  - `state` every ~2 s: version, queued captured records, capture stats, search-run progress
 *  - `response` to a request sent with `request()`
 * Captured records are normalised and ingested like any import, then acknowledged
 * so the extension can drop them from its queue.
 */
import { db, getSettings } from "@/database/db";
import { normalizeRecord } from "@/services/data-providers/normalize";
import { ingestListings } from "@/services/tracking/ingest";
import { scanner } from "@/services/scanner/scanner";
import type { NormalizedListing } from "@/types";

export interface RunStatus {
  active: boolean;
  total: number;
  done: number;
  current: string | null;
  captured: number;
  cancelled: boolean;
  finishedAt: number | null;
}

export interface ExtensionState {
  installed: boolean;
  version?: string;
  queued: number;
  capturedTotal: number;
  lastCaptureAt: number | null;
  run: RunStatus | null;
  /** Records ingested into this app since it was opened. */
  ingestedThisSession: number;
  lastIngestAt: number | null;
}

interface QueueEntry {
  key: string;
  record: unknown;
}

interface StateMessage {
  version: string;
  pending: QueueEntry[];
  queued: number;
  stats: { capturedTotal: number; lastCaptureAt: number | null };
  run: RunStatus | null;
}

const STALE_MS = 7000;

export async function ingestCaptured(entries: QueueEntry[], now = Date.now()): Promise<{ accepted: NormalizedListing[]; rejected: number; created: number; updated: number }> {
  const settings = await getSettings();
  const accepted: NormalizedListing[] = [];
  let rejected = 0;
  for (const e of entries) {
    const r = normalizeRecord(e.record, { source: "extension", sourceLabel: "Browser capture", defaultCurrency: settings.general.currency, observedAt: now, defaultPlatform: "vinted" });
    if (r.ok) accepted.push(r.listing);
    else rejected += 1;
  }
  if (accepted.length === 0) return { accepted, rejected, created: 0, updated: 0 };
  const ingest = await ingestListings(accepted);
  await db.imports.add({
    at: now,
    source: "extension",
    fileName: "Browser capture",
    received: entries.length,
    accepted: accepted.length,
    rejected,
    created: ingest.created,
    updated: ingest.updated,
    duplicates: ingest.duplicates,
    errors: [],
  });
  return { accepted, rejected, created: ingest.created, updated: ingest.updated };
}

class ExtensionBridge {
  private state: ExtensionState = { installed: false, queued: 0, capturedTotal: 0, lastCaptureAt: null, run: null, ingestedThisSession: 0, lastIngestAt: null };
  private listeners = new Set<() => void>();
  private lastHeard = 0;
  private started = false;
  private ingesting = false;
  private nextRequestId = 1;
  private waiting = new Map<number, (result: unknown) => void>();

  init() {
    if (this.started || typeof window === "undefined") return;
    this.started = true;
    window.addEventListener("message", (e) => this.onMessage(e));
    setInterval(() => {
      if (this.state.installed && Date.now() - this.lastHeard > STALE_MS && document.visibilityState === "visible") this.set({ installed: false });
    }, 2000);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getState = () => this.state;

  private set(patch: Partial<ExtensionState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  private onMessage(e: MessageEvent) {
    if (e.source !== window || e.origin !== window.location.origin) return;
    const data = e.data as { __vintedScoutExt?: string; requestId?: number; result?: unknown } & Partial<StateMessage>;
    if (!data || typeof data.__vintedScoutExt !== "string") return;
    if (data.__vintedScoutExt === "response" && typeof data.requestId === "number") {
      this.waiting.get(data.requestId)?.(data.result);
      this.waiting.delete(data.requestId);
      return;
    }
    if (data.__vintedScoutExt === "state") {
      this.lastHeard = Date.now();
      const prevRun = this.state.run;
      this.set({
        installed: true,
        version: data.version,
        queued: data.queued ?? 0,
        capturedTotal: data.stats?.capturedTotal ?? 0,
        lastCaptureAt: data.stats?.lastCaptureAt ?? null,
        run: data.run ?? null,
      });
      if (prevRun?.active && data.run && !data.run.active) scanner.requestAnalysis("import", 200);
      if (Array.isArray(data.pending) && data.pending.length > 0) void this.ingest(data.pending);
    }
  }

  private async ingest(entries: QueueEntry[]) {
    if (this.ingesting) return;
    this.ingesting = true;
    try {
      const res = await ingestCaptured(entries);
      await this.request("ack", { keys: entries.map((e) => e.key) });
      if (res.accepted.length > 0) {
        this.set({ ingestedThisSession: this.state.ingestedThisSession + res.accepted.length, lastIngestAt: Date.now() });
        scanner.requestAnalysis("import", 1500);
      }
    } catch (err) {
      console.error("Vinted Scout: could not store captured listings", err);
    } finally {
      this.ingesting = false;
    }
  }

  request<T = { ok?: boolean; error?: string }>(type: string, payload: Record<string, unknown> = {}, timeoutMs = 8000): Promise<T> {
    const requestId = this.nextRequestId++;
    return new Promise<T>((resolve) => {
      const timer = setTimeout(() => {
        this.waiting.delete(requestId);
        resolve({ error: "The browser extension did not respond." } as T);
      }, timeoutMs);
      this.waiting.set(requestId, (result) => {
        clearTimeout(timer);
        resolve(result as T);
      });
      window.postMessage({ ...payload, __vintedScoutApp: type, requestId }, window.location.origin);
    });
  }

  runSearches(searches: { url: string; label: string }[]) {
    return this.request<{ ok?: boolean; total?: number; error?: string }>("run-searches", { searches });
  }

  cancelRun() {
    return this.request("cancel-run");
  }

  openUrls(urls: string[]) {
    return this.request<{ ok?: boolean; opened?: number; error?: string }>("open-urls", { urls });
  }
}

export const extensionBridge = new ExtensionBridge();
