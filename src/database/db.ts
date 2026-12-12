import Dexie, { type Table } from "dexie";
import type {
  AppNotification,
  AppSettings,
  CustomRule,
  ImportRecord,
  MarketSnapshot,
  Product,
  ProductAnalysis,
  ProductSnapshot,
  RuleMatch,
  SavedProduct,
  ScanLogEntry,
  ScoreHistoryPoint,
  SearchProfile,
  Watchlist,
} from "@/types";
import { applyVersions } from "./migrations";
import { DEFAULT_SETTINGS, withDefaults } from "@/config/defaults";

export class ScoutDatabase extends Dexie {
  products!: Table<Product, string>;
  snapshots!: Table<ProductSnapshot, number>;
  analyses!: Table<ProductAnalysis, string>;
  scoreHistory!: Table<ScoreHistoryPoint, number>;
  marketSnapshots!: Table<MarketSnapshot, number>;
  profiles!: Table<SearchProfile, string>;
  rules!: Table<CustomRule, string>;
  ruleMatches!: Table<RuleMatch, [string, string]>;
  saved!: Table<SavedProduct, string>;
  watchlists!: Table<Watchlist, string>;
  notifications!: Table<AppNotification, number>;
  settings!: Table<AppSettings, string>;
  imports!: Table<ImportRecord, number>;
  scanLog!: Table<ScanLogEntry, number>;

  constructor(name = "vinted-scout") {
    super(name);
    applyVersions(this);
  }
}

export const db = new ScoutDatabase();

export async function getSettings(database: ScoutDatabase = db): Promise<AppSettings> {
  const stored = await database.settings.get("app");
  return withDefaults(stored);
}

export async function saveSettings(update: (s: AppSettings) => AppSettings, database: ScoutDatabase = db): Promise<AppSettings> {
  return database.transaction("rw", database.settings, async () => {
    const current = await getSettings(database);
    const next = { ...update(current), id: "app" as const, updatedAt: Date.now() };
    await database.settings.put(next);
    return next;
  });
}

export async function resetSettings(database: ScoutDatabase = db): Promise<void> {
  await database.settings.put({ ...structuredClone(DEFAULT_SETTINGS), updatedAt: Date.now() });
}

/** Patch a profile (get + put avoids Dexie's deep key-path typing on recursive rule trees). */
export async function patchProfile(id: string, patch: Partial<SearchProfile>, database: ScoutDatabase = db): Promise<void> {
  await database.transaction("rw", database.profiles, async () => {
    const p = await database.profiles.get(id);
    if (p) await database.profiles.put({ ...p, ...patch, updatedAt: Date.now() });
  });
}

export async function patchRule(id: string, patch: Partial<CustomRule>, database: ScoutDatabase = db): Promise<void> {
  await database.transaction("rw", database.rules, async () => {
    const r = await database.rules.get(id);
    if (r) await database.rules.put({ ...r, ...patch, updatedAt: Date.now() });
  });
}
