import type { ScanLogEntry } from "@/types";
import { db, getSettings, saveSettings } from "@/database/db";
import { getPollingProviders } from "@/services/data-providers/registry";
import type { ProviderQuery } from "@/services/data-providers/types";
import { ingestListings } from "@/services/tracking/ingest";
import { runAnalysis } from "./pipeline";

/**
 * Scanner controller. Runs inside the open browser tab only: when the tab is
 * closed nothing runs (browsers throttle background tabs, but intervals of a
 * minute or more still fire while the tab is open).
 *
 * Each cycle: poll every enabled polling provider → ingest → analyse → log.
 * Without a polling provider a cycle still re-analyses stored data, which
 * keeps time-based scores (freshness, velocity windows) and rules current.
 */
export interface ScannerState {
  enabled: boolean;
  busy: boolean;
  intervalMinutes: number;
  lastRunAt: number | null;
  nextRunAt: number | null;
  lastError: string | null;
  lastSummary: ScanLogEntry | null;
  pollingSources: number;
}

type Listener = () => void;

class ScannerController {
  private state: ScannerState = {
    enabled: false,
    busy: false,
    intervalMinutes: 5,
    lastRunAt: null,
    nextRunAt: null,
    lastError: null,
    lastSummary: null,
    pollingSources: 0,
  };
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private debounce: ReturnType<typeof setTimeout> | null = null;
  private initialized = false;

  getState = (): ScannerState => this.state;

  subscribe = (l: Listener): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private set(patch: Partial<ScannerState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  /** Restore persisted scanner state after page load. */
  async init(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    const settings = await getSettings();
    const last = await db.scanLog.orderBy("at").last();
    this.set({
      enabled: settings.scanner.enabled,
      intervalMinutes: settings.scanner.intervalMinutes,
      lastRunAt: last?.at ?? null,
      lastSummary: last ?? null,
      pollingSources: getPollingProviders(settings.scanner).length,
    });
    if (settings.scanner.enabled) this.schedule(0);
    else void this.runCycle("settings", false);
  }

  async start(): Promise<void> {
    await saveSettings((s) => ({ ...s, scanner: { ...s.scanner, enabled: true } }));
    this.set({ enabled: true });
    this.schedule(0);
  }

  async pause(): Promise<void> {
    await saveSettings((s) => ({ ...s, scanner: { ...s.scanner, enabled: false } }));
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.set({ enabled: false, nextRunAt: null });
  }

  async setInterval(minutes: number): Promise<void> {
    await saveSettings((s) => ({ ...s, scanner: { ...s.scanner, intervalMinutes: minutes as 1 | 5 | 15 | 30 | 60 } }));
    this.set({ intervalMinutes: minutes });
    if (this.state.enabled) this.schedule(minutes * 60_000);
  }

  /** Run a full cycle now (polls providers if enabled). */
  runNow(): Promise<void> {
    return this.runCycle("manual", true);
  }

  /** Re-analyse soon (debounced) after data or settings changes, without polling. */
  requestAnalysis(trigger: ScanLogEntry["trigger"] = "settings", delay = 400): void {
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => void this.runCycle(trigger, false), delay);
  }

  /** Run immediately and wait (used after imports). */
  analyseNow(trigger: ScanLogEntry["trigger"] = "import"): Promise<void> {
    return this.runCycle(trigger, false);
  }

  private schedule(delayMs: number) {
    if (this.timer) clearTimeout(this.timer);
    this.set({ nextRunAt: Date.now() + delayMs });
    this.timer = setTimeout(async () => {
      await this.runCycle("interval", true);
      if (this.state.enabled) this.schedule(this.state.intervalMinutes * 60_000);
    }, delayMs);
  }

  private runCycle(trigger: ScanLogEntry["trigger"], poll: boolean): Promise<void> {
    // Serialize cycles: never run two analyses concurrently.
    const job = this.queue.then(() => this.doCycle(trigger, poll));
    this.queue = job.catch(() => undefined);
    return job;
  }

  private async doCycle(trigger: ScanLogEntry["trigger"], poll: boolean): Promise<void> {
    this.set({ busy: true });
    const started = Date.now();
    let fetched = 0;
    const errors: string[] = [];
    try {
      const settings = await getSettings();
      const providers = poll ? getPollingProviders(settings.scanner) : [];
      this.set({ pollingSources: getPollingProviders(settings.scanner).length });
      if (providers.length > 0) {
        const profiles = (await db.profiles.toArray()).filter((p) => p.active);
        const queries: ProviderQuery[] = profiles.map((p) => ({ profileId: p.id, filters: p.filters }));
        for (const provider of providers) {
          try {
            const res = await provider.fetchListings!({ queries, defaultCurrency: settings.general.currency });
            fetched += res.listings.length;
            await ingestListings(res.listings);
            if (res.rejected.length) errors.push(`${provider.label}: ${res.rejected.length} records rejected (${res.rejected[0].reason})`);
          } catch (e) {
            errors.push(`${provider.label}: ${(e as Error).message}`);
          }
        }
      }
      const summary = await runAnalysis();
      const entry: ScanLogEntry = {
        at: started,
        durationMs: Date.now() - started,
        trigger,
        productsAnalysed: summary.productsAnalysed,
        fetched,
        newMatches: summary.newMatches,
        notifications: summary.notifications,
        error: errors.length ? errors.join(" · ") : undefined,
      };
      await db.scanLog.add(entry);
      await pruneScanLog();
      this.set({ lastRunAt: started, lastSummary: entry, lastError: entry.error ?? null });
    } catch (e) {
      const message = (e as Error).message;
      this.set({ lastError: message });
      await db.scanLog.add({ at: started, durationMs: Date.now() - started, trigger, productsAnalysed: 0, fetched, newMatches: 0, notifications: 0, error: message });
    } finally {
      this.set({ busy: false });
    }
  }
}

async function pruneScanLog(keep = 200): Promise<void> {
  const count = await db.scanLog.count();
  if (count <= keep) return;
  const oldest = await db.scanLog.orderBy("at").limit(count - keep).primaryKeys();
  await db.scanLog.bulkDelete(oldest);
}

export const scanner = new ScannerController();
