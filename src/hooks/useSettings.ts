import { useLiveQuery } from "dexie-react-hooks";
import { useCallback } from "react";
import { db, saveSettings } from "@/database/db";
import { DEFAULT_SETTINGS, withDefaults } from "@/config/defaults";
import type { AppSettings } from "@/types";
import { scanner } from "@/services/scanner/scanner";

/** Settings that, when changed, require re-analysis. */
const ANALYSIS_KEYS: Array<keyof AppSettings> = ["profit", "ranking", "notifications"];

export function useSettings(): { settings: AppSettings; loaded: boolean; update: (fn: (s: AppSettings) => AppSettings) => Promise<void> } {
  const stored = useLiveQuery(() => db.settings.get("app"), [], null);
  const settings = stored === null ? DEFAULT_SETTINGS : withDefaults(stored);
  const update = useCallback(async (fn: (s: AppSettings) => AppSettings) => {
    let changedAnalysis = false;
    await saveSettings((s) => {
      const next = fn(s);
      changedAnalysis = ANALYSIS_KEYS.some((k) => JSON.stringify(next[k]) !== JSON.stringify(s[k]));
      return next;
    });
    if (changedAnalysis) scanner.requestAnalysis("settings", 600);
  }, []);
  return { settings, loaded: stored !== null, update };
}
