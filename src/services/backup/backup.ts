import { z } from "zod";
import { db as defaultDb, type ScoutDatabase } from "@/database/db";
import { BACKUP_FORMAT_VERSION, CURRENT_DB_VERSION, migrateBackup } from "@/database/migrations";
import { TABLE_NAMES } from "@/database/schema";

export const BACKUP_APP_ID = "vinted-scout";

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  formatVersion: number;
  dbVersion: number;
  exportedAt: string;
  counts: Record<string, number>;
  tables: Record<string, unknown[]>;
}

const EnvelopeSchema = z.object({
  app: z.literal(BACKUP_APP_ID),
  formatVersion: z.number().int().positive(),
  dbVersion: z.number().int().positive().optional(),
  exportedAt: z.string(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

/** Primary-key fields each table's rows must contain. */
const REQUIRED_KEYS: Record<string, string[]> = {
  products: ["id", "title", "price"],
  snapshots: ["productId", "observedAt"],
  analyses: ["productId"],
  scoreHistory: ["productId", "at"],
  marketSnapshots: ["groupKey", "at"],
  profiles: ["id", "name", "filters"],
  rules: ["id", "name", "root"],
  ruleMatches: ["ruleId", "productId"],
  saved: ["productId", "status"],
  watchlists: ["id", "name"],
  notifications: ["dedupeKey", "title"],
  settings: ["id"],
  imports: ["at"],
  scanLog: ["at"],
};

export async function exportDatabase(database: ScoutDatabase = defaultDb): Promise<BackupFile> {
  const tables: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  await database.transaction("r", database.tables, async () => {
    for (const name of TABLE_NAMES) {
      tables[name] = await database.table(name).toArray();
      counts[name] = tables[name].length;
    }
  });
  return { app: BACKUP_APP_ID, formatVersion: BACKUP_FORMAT_VERSION, dbVersion: CURRENT_DB_VERSION, exportedAt: new Date().toISOString(), counts, tables };
}

export interface ValidatedBackup {
  tables: Record<string, Record<string, unknown>[]>;
  counts: Record<string, number>;
  exportedAt: string;
  warnings: string[];
}

/** Validates (and migrates) a backup file without writing anything. */
export function validateBackup(text: string): ValidatedBackup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("The file is not valid JSON.");
  }
  const parsed = EnvelopeSchema.safeParse(json);
  if (!parsed.success) throw new Error("This is not a Vinted Scout backup file (missing or invalid envelope).");
  const migrated = migrateBackup(parsed.data.formatVersion, parsed.data.tables as Record<string, unknown>) as Record<string, Record<string, unknown>[]>;
  const tables: Record<string, Record<string, unknown>[]> = {};
  const counts: Record<string, number> = {};
  const warnings: string[] = [];
  for (const [name, rows] of Object.entries(migrated)) {
    if (!(TABLE_NAMES as string[]).includes(name)) {
      warnings.push(`Unknown table "${name}" ignored.`);
      continue;
    }
    const required = REQUIRED_KEYS[name] ?? [];
    const valid = rows.filter((r) => required.every((k) => r[k] !== undefined && r[k] !== null));
    if (valid.length !== rows.length) warnings.push(`${rows.length - valid.length} invalid rows skipped in "${name}".`);
    tables[name] = valid;
    counts[name] = valid.length;
  }
  return { tables, counts, exportedAt: parsed.data.exportedAt, warnings };
}

/**
 * Restore a validated backup. "replace" clears every table first; "merge"
 * upserts rows by primary key (auto-increment ids are dropped to avoid clashes,
 * except for notifications whose dedupe key is unique).
 */
export async function restoreBackup(backup: ValidatedBackup, mode: "replace" | "merge", database: ScoutDatabase = defaultDb): Promise<void> {
  await database.transaction("rw", database.tables, async () => {
    if (mode === "replace") for (const t of database.tables) await t.clear();
    for (const [name, rows] of Object.entries(backup.tables)) {
      const table = database.table(name);
      if (mode === "merge" && ["snapshots", "scoreHistory", "marketSnapshots", "imports", "scanLog", "notifications"].includes(name)) {
        for (const row of rows) {
          const { id: _id, ...rest } = row;
          void _id;
          if (name === "snapshots") {
            const dup = await database.snapshots.where("[productId+observedAt]").equals([rest.productId as string, rest.observedAt as number]).count();
            if (dup) continue;
          }
          if (name === "notifications") {
            const dup = await database.notifications.where("dedupeKey").equals(rest.dedupeKey as string).count();
            if (dup) continue;
          }
          await table.add(rest);
        }
      } else {
        await table.bulkPut(rows);
      }
    }
  });
}

export async function clearAllData(database: ScoutDatabase = defaultDb): Promise<void> {
  await database.transaction("rw", database.tables, async () => {
    for (const t of database.tables) await t.clear();
  });
}

/** Remove synthetic demo data and everything that references it. */
/**
 * Permanently deletes listings and everything stored about them: observation
 * history, analyses, score history, rule matches, saved entries and
 * notifications. Listings that pointed at a deleted one as their original
 * ("re-post of") are un-linked so they are not hidden as duplicates.
 */
export async function deleteProducts(ids: string[], database: ScoutDatabase = defaultDb): Promise<number> {
  if (ids.length === 0) return 0;
  const idSet = new Set(ids);
  await database.transaction(
    "rw",
    [database.products, database.snapshots, database.analyses, database.scoreHistory, database.ruleMatches, database.saved, database.notifications],
    async () => {
      await database.products.bulkDelete(ids);
      await database.snapshots.where("productId").anyOf(ids).delete();
      await database.analyses.bulkDelete(ids);
      await database.scoreHistory.where("productId").anyOf(ids).delete();
      await database.ruleMatches.where("productId").anyOf(ids).delete();
      await database.saved.bulkDelete(ids);
      await database.notifications.where("productId").anyOf(ids).delete();
      await database.products
        .where("duplicateOf")
        .anyOf(ids)
        .modify((p) => {
          if (p.duplicateOf && idSet.has(p.duplicateOf)) delete p.duplicateOf;
        });
    },
  );
  return ids.length;
}

export async function removeDemoData(database: ScoutDatabase = defaultDb): Promise<number> {
  const ids = (await database.products.where("source").equals("demo").primaryKeys()) as string[];
  return deleteProducts(ids, database);
}

/** IDs of listings captured by the browser extension; saved products are left out when `keepSaved`. */
export async function capturedProductIds(keepSaved: boolean, database: ScoutDatabase = defaultDb): Promise<string[]> {
  const ids = (await database.products.where("source").equals("extension").primaryKeys()) as string[];
  if (!keepSaved) return ids;
  const saved = new Set((await database.saved.toCollection().primaryKeys()) as string[]);
  return ids.filter((id) => !saved.has(id));
}

export interface StorageInfo {
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
  counts: Record<string, number>;
}

export async function getStorageInfo(database: ScoutDatabase = defaultDb): Promise<StorageInfo> {
  const counts: Record<string, number> = {};
  for (const name of TABLE_NAMES) counts[name] = await database.table(name).count();
  let usage: number | null = null;
  let quota: number | null = null;
  let persisted: boolean | null = null;
  if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
    const e = await navigator.storage.estimate();
    usage = e.usage ?? null;
    quota = e.quota ?? null;
    persisted = navigator.storage.persisted ? await navigator.storage.persisted() : null;
  }
  return { usage, quota, persisted, counts };
}

/** Ask the browser not to evict our data under storage pressure. */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  return navigator.storage.persist();
}

export function downloadText(fileName: string, text: string, mime = "application/json"): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
