import type Dexie from "dexie";
import type { Transaction } from "dexie";
import { SCHEMA_V1 } from "./schema";

export interface DbVersion {
  version: number;
  stores: Record<string, string>;
  upgrade?: (tx: Transaction) => Promise<void>;
}

/**
 * Ordered list of database versions. To change the schema, append a new
 * version with the full store definitions and an optional upgrade function
 * that transforms existing rows. Dexie runs every pending upgrade in order,
 * so user data survives application updates.
 */
export const DB_VERSIONS: DbVersion[] = [{ version: 1, stores: SCHEMA_V1 }];

export const CURRENT_DB_VERSION = DB_VERSIONS[DB_VERSIONS.length - 1].version;

export function applyVersions(db: Dexie): void {
  for (const v of DB_VERSIONS) {
    const def = db.version(v.version).stores(v.stores);
    if (v.upgrade) def.upgrade(v.upgrade);
  }
}

/**
 * Backup files carry their own format version so older exports can be
 * transformed before they are imported into a newer app.
 */
export const BACKUP_FORMAT_VERSION = 1;

type BackupMigration = (data: Record<string, unknown>) => Record<string, unknown>;

/** Keyed by the version being migrated FROM. */
const BACKUP_MIGRATIONS: Record<number, BackupMigration> = {};

export function migrateBackup(formatVersion: number, data: Record<string, unknown>): Record<string, unknown> {
  if (formatVersion > BACKUP_FORMAT_VERSION) {
    throw new Error(`This backup was created by a newer version of Vinted Scout (format ${formatVersion}). Please update the app.`);
  }
  let current = data;
  for (let v = formatVersion; v < BACKUP_FORMAT_VERSION; v++) {
    const m = BACKUP_MIGRATIONS[v];
    if (!m) throw new Error(`No migration available for backup format ${v}.`);
    current = m(current);
  }
  return current;
}
