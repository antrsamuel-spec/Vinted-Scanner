import { db } from "@/database/db";
import type { SavedProduct, SavedStatus, Watchlist } from "@/types";
import { newId } from "@/utils/id";
import { scanner } from "@/services/scanner/scanner";

export async function saveProduct(productId: string, status: SavedStatus = "watching", watchlistId?: string): Promise<void> {
  const now = Date.now();
  const existing = await db.saved.get(productId);
  if (existing) {
    await db.saved.update(productId, {
      status,
      watchlistIds: watchlistId && !existing.watchlistIds.includes(watchlistId) ? [...existing.watchlistIds, watchlistId] : existing.watchlistIds,
      updatedAt: now,
    });
  } else {
    await db.saved.put({ productId, status, watchlistIds: watchlistId ? [watchlistId] : [], notes: "", savedAt: now, updatedAt: now });
  }
  if (status === "ignored") scanner.requestAnalysis("settings", 200);
}

export async function unsaveProduct(productId: string): Promise<void> {
  const existing = await db.saved.get(productId);
  await db.saved.delete(productId);
  if (existing && (existing.status === "ignored" || existing.resaleOverride != null || existing.actualSalePrice != null)) scanner.requestAnalysis("settings", 200);
}

/** Fields that change analysis results (resale evidence or exclusion). */
const ANALYSIS_FIELDS: Array<keyof SavedProduct> = ["resaleOverride", "actualSalePrice", "status"];

export async function updateSaved(productId: string, patch: Partial<SavedProduct>): Promise<void> {
  const existing = await db.saved.get(productId);
  const now = Date.now();
  if (!existing) {
    await db.saved.put({ productId, status: "watching", watchlistIds: [], notes: "", savedAt: now, ...patch, updatedAt: now });
  } else {
    await db.saved.update(productId, { ...patch, updatedAt: now });
  }
  if (ANALYSIS_FIELDS.some((k) => k in patch)) scanner.requestAnalysis("settings", 300);
}

export async function createWatchlist(name: string, colour: string): Promise<Watchlist> {
  const w: Watchlist = { id: newId("wl"), name: name.trim() || "Untitled", colour, createdAt: Date.now() };
  await db.watchlists.put(w);
  return w;
}

export async function deleteWatchlist(id: string): Promise<void> {
  await db.transaction("rw", db.watchlists, db.saved, async () => {
    await db.watchlists.delete(id);
    const affected = await db.saved.where("watchlistIds").equals(id).toArray();
    for (const s of affected) await db.saved.update(s.productId, { watchlistIds: s.watchlistIds.filter((w) => w !== id) });
  });
}

export async function toggleWatchlist(productId: string, watchlistId: string): Promise<void> {
  const s = await db.saved.get(productId);
  if (!s) {
    await saveProduct(productId, "watching", watchlistId);
    return;
  }
  const ids = s.watchlistIds.includes(watchlistId) ? s.watchlistIds.filter((w) => w !== watchlistId) : [...s.watchlistIds, watchlistId];
  await db.saved.update(productId, { watchlistIds: ids, updatedAt: Date.now() });
}
