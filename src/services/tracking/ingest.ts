import type { NormalizedListing, Product, ProductSnapshot } from "@/types";
import { db as defaultDb, type ScoutDatabase } from "@/database/db";
import { normalizeKey } from "@/utils/text";
import { fingerprintOf, productIdOf } from "./identity";

export interface IngestResult {
  received: number;
  created: number;
  updated: number;
  snapshotsAdded: number;
  /** New products that look like re-posts of existing products. */
  duplicates: number;
  /** Observations of a product at a timestamp already stored. */
  repeatedObservations: number;
  touchedIds: string[];
}

/** Rebuild the time-dependent fields of a product from its full snapshot history. */
export function applyHistory(product: Product, snapshots: ProductSnapshot[]): Product {
  if (snapshots.length === 0) return product;
  const sorted = [...snapshots].sort((a, b) => a.observedAt - b.observedAt);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  let changes = 0;
  for (let i = 1; i < sorted.length; i++) if (sorted[i].price !== sorted[i - 1].price) changes++;
  let statusChangedAt: number | undefined;
  for (let i = 1; i < sorted.length; i++) if (sorted[i].status !== sorted[i - 1].status) statusChangedAt = sorted[i].observedAt;
  const latestFav = [...sorted].reverse().find((s) => s.favourites != null);
  const latestViews = [...sorted].reverse().find((s) => s.views != null);
  return {
    ...product,
    firstSeenAt: first.observedAt,
    lastSeenAt: last.observedAt,
    firstObservedPrice: first.price,
    price: last.price,
    status: last.status,
    statusChangedAt,
    favourites: latestFav?.favourites ?? null,
    views: latestViews?.views ?? null,
    observationCount: sorted.length,
    priceChangeCount: changes,
  };
}

function mergeDescriptive(existing: Product | undefined, l: NormalizedListing, id: string, fingerprint: string): Product {
  // Newer observations replace descriptive fields, but a missing value never erases a known one.
  const keep = <T,>(next: T | undefined, prev: T | undefined) => (next !== undefined ? next : prev);
  return {
    id,
    platform: l.platform,
    externalId: keep(l.externalId, existing?.externalId),
    fingerprint,
    duplicateOf: existing?.duplicateOf,
    url: keep(l.url, existing?.url),
    title: l.title,
    description: keep(l.description, existing?.description),
    brand: keep(l.brand, existing?.brand),
    brandKey: normalizeKey(keep(l.brand, existing?.brand)),
    category: keep(l.category, existing?.category),
    categoryKey: normalizeKey(keep(l.category, existing?.category)),
    subcategory: keep(l.subcategory, existing?.subcategory),
    gender: keep(l.gender, existing?.gender),
    size: keep(l.size, existing?.size),
    condition: l.condition !== "unknown" ? l.condition : (existing?.condition ?? "unknown"),
    colour: keep(l.colour, existing?.colour),
    material: keep(l.material, existing?.material),
    location: keep(l.location, existing?.location),
    country: keep(l.country, existing?.country),
    price: l.price,
    currency: l.currency,
    originalPrice: keep(l.originalPrice, existing?.originalPrice),
    shippingPrice: keep(l.shippingPrice, existing?.shippingPrice),
    favourites: l.favourites ?? existing?.favourites ?? null,
    views: l.views ?? existing?.views ?? null,
    images: l.images.length > 0 ? l.images : (existing?.images ?? []),
    sellerId: keep(l.sellerId, existing?.sellerId),
    sellerName: keep(l.sellerName, existing?.sellerName),
    listedAt: keep(l.listedAt, existing?.listedAt),
    status: l.status,
    statusReported: l.statusReported || (existing?.statusReported ?? false),
    statusChangedAt: existing?.statusChangedAt,
    firstSeenAt: existing?.firstSeenAt ?? l.observedAt,
    lastSeenAt: l.observedAt,
    observationCount: existing?.observationCount ?? 0,
    source: existing?.source ?? l.source,
    sourceLabel: existing?.sourceLabel ?? l.sourceLabel,
    firstObservedPrice: existing?.firstObservedPrice ?? l.price,
    priceChangeCount: existing?.priceChangeCount ?? 0,
  };
}

/**
 * Insert or update listings. Guarantees:
 * - one product per stable id (no duplicates across imports);
 * - one snapshot per (product, observation time);
 * - out-of-order (historical) imports extend history without overwriting newer data;
 * - new ids whose content fingerprint matches an existing product are flagged `duplicateOf`.
 */
export async function ingestListings(listings: NormalizedListing[], database: ScoutDatabase = defaultDb): Promise<IngestResult> {
  const result: IngestResult = {
    received: listings.length,
    created: 0,
    updated: 0,
    snapshotsAdded: 0,
    duplicates: 0,
    repeatedObservations: 0,
    touchedIds: [],
  };
  if (listings.length === 0) return result;
  const ordered = [...listings].sort((a, b) => a.observedAt - b.observedAt);

  await database.transaction("rw", database.products, database.snapshots, async () => {
    const ids = [...new Set(ordered.map(productIdOf))];
    const existingRows = await database.products.bulkGet(ids);
    const cache = new Map<string, Product>();
    existingRows.forEach((p) => p && cache.set(p.id, p));
    const existedBefore = new Set(cache.keys());
    const touched = new Set<string>();
    const newSnapshots: ProductSnapshot[] = [];
    const seenObs = new Set<string>();

    for (const l of ordered) {
      const id = productIdOf(l);
      const fingerprint = fingerprintOf(l);
      const existing = cache.get(id);
      const obsKey = `${id}@${l.observedAt}`;
      if (seenObs.has(obsKey)) {
        result.repeatedObservations++;
        continue;
      }
      seenObs.add(obsKey);
      if (existing) {
        const dup = await database.snapshots.where("[productId+observedAt]").equals([id, l.observedAt]).count();
        if (dup > 0) {
          result.repeatedObservations++;
          continue;
        }
      }

      let product: Product;
      if (!existing || l.observedAt >= existing.lastSeenAt) {
        product = mergeDescriptive(existing, l, id, fingerprint);
      } else {
        // Historical observation: only extend history.
        product = { ...existing };
      }
      if (!existing) {
        const twin = await database.products.where("fingerprint").equals(fingerprint).first();
        const batchTwin = [...cache.values()].find((p) => p.fingerprint === fingerprint && p.id !== id);
        const original = twin && twin.id !== id ? twin : batchTwin;
        if (original) {
          product.duplicateOf = original.duplicateOf ?? original.id;
          result.duplicates++;
        }
      }
      cache.set(id, product);
      touched.add(id);
      newSnapshots.push({
        productId: id,
        observedAt: l.observedAt,
        price: l.price,
        favourites: l.favourites,
        views: l.views,
        status: l.status,
        source: l.source,
      });
    }

    if (newSnapshots.length > 0) await database.snapshots.bulkAdd(newSnapshots);
    result.snapshotsAdded = newSnapshots.length;

    const finalProducts: Product[] = [];
    for (const id of touched) {
      const snaps = await database.snapshots.where("productId").equals(id).toArray();
      finalProducts.push(applyHistory(cache.get(id)!, snaps));
      if (existedBefore.has(id)) result.updated++;
      else result.created++;
    }
    await database.products.bulkPut(finalProducts);
    result.touchedIds = [...touched];
  });
  return result;
}
