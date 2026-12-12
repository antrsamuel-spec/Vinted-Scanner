/**
 * IndexedDB schema, one entry per database version. Never edit a released
 * version: add a new entry with the changed stores and, if needed, an
 * upgrade function in migrations.ts.
 *
 * Price history and favourite history are stored as rows of `snapshots`
 * (one row per observation, holding price, favourites, views and status).
 */
export const SCHEMA_V1: Record<string, string> = {
  products: "id, fingerprint, brandKey, categoryKey, status, firstSeenAt, lastSeenAt, source, duplicateOf",
  snapshots: "++id, productId, observedAt, [productId+observedAt]",
  analyses: "productId, computedAt",
  scoreHistory: "++id, productId, at, [productId+at]",
  marketSnapshots: "++id, groupKey, at, [groupKey+at]",
  profiles: "id, createdAt",
  rules: "id, createdAt",
  ruleMatches: "[ruleId+productId], ruleId, productId, firstMatchedAt",
  saved: "productId, status, savedAt, *watchlistIds",
  watchlists: "id, createdAt",
  notifications: "++id, &dedupeKey, createdAt, read, type, productId",
  settings: "id",
  imports: "++id, at",
  scanLog: "++id, at",
};

export const TABLE_NAMES = Object.keys(SCHEMA_V1) as Array<keyof typeof SCHEMA_V1>;
