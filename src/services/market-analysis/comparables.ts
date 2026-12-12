import type { MarketStats, Product, ProductCondition } from "@/types";
import { mean, median, quantile } from "@/utils/stats";
import { titleCase } from "@/utils/text";

/**
 * Comparable groups, most specific first. A product's market is taken from
 * the most specific group that has enough comparables (excluding itself).
 *   level 0: brand + category + condition bucket
 *   level 1: brand + category
 *   level 2: category + condition bucket
 *   level 3: category
 * Without a category no comparable market can be established.
 */
export const LEVEL_LABELS = ["Same brand, category & condition", "Same brand & category", "Same category & condition", "Same category"];

export type ConditionBucket = "new" | "used" | "worn";

export function conditionBucket(c: ProductCondition): ConditionBucket | undefined {
  if (c === "new_with_tags" || c === "new_without_tags") return "new";
  if (c === "very_good" || c === "good") return "used";
  if (c === "satisfactory") return "worn";
  return undefined;
}

export interface GroupRef {
  key: string;
  level: number;
  label: string;
}

export function groupRefsFor(p: Pick<Product, "brandKey" | "categoryKey" | "condition" | "brand" | "category">): GroupRef[] {
  const refs: GroupRef[] = [];
  if (!p.categoryKey) return refs;
  const bucket = conditionBucket(p.condition);
  const cat = p.category ?? titleCase(p.categoryKey);
  if (p.brandKey && bucket) refs.push({ key: `b:${p.brandKey}|c:${p.categoryKey}|q:${bucket}`, level: 0, label: `${p.brand} · ${cat} · ${bucket}` });
  if (p.brandKey) refs.push({ key: `b:${p.brandKey}|c:${p.categoryKey}`, level: 1, label: `${p.brand} · ${cat}` });
  if (bucket) refs.push({ key: `c:${p.categoryKey}|q:${bucket}`, level: 2, label: `${cat} · ${bucket}` });
  refs.push({ key: `c:${p.categoryKey}`, level: 3, label: cat });
  return refs;
}

export interface MarketOptions {
  minComparables: number;
  horizonDays: number;
  now: number;
}

const DAY = 86_400_000;

export class MarketIndex {
  private groups = new Map<string, { ref: GroupRef; members: Product[] }>();
  private verifiedSales = new Map<string, number[]>();

  constructor(products: Product[], verifiedSales: Array<{ product: Product; salePrice: number }> = []) {
    for (const p of products) {
      if (p.duplicateOf) continue;
      for (const ref of groupRefsFor(p)) {
        let g = this.groups.get(ref.key);
        if (!g) {
          g = { ref, members: [] };
          this.groups.set(ref.key, g);
        }
        g.members.push(p);
      }
    }
    for (const s of verifiedSales) {
      for (const ref of groupRefsFor(s.product)) {
        const list = this.verifiedSales.get(ref.key) ?? [];
        list.push(s.salePrice);
        this.verifiedSales.set(ref.key, list);
      }
    }
  }

  groupKeys(): string[] {
    return [...this.groups.keys()];
  }

  groupRef(key: string): GroupRef | undefined {
    return this.groups.get(key)?.ref;
  }

  /** Stats of a whole group (no exclusion), for analytics. */
  groupStats(key: string, opts: MarketOptions): MarketStats | null {
    const g = this.groups.get(key);
    if (!g) return null;
    return this.compute(g.ref, g.members, opts);
  }

  /** Market for a product: most specific sufficient group, excluding the product itself. */
  statsFor(product: Product, opts: MarketOptions): MarketStats | null {
    for (const ref of groupRefsFor(product)) {
      const g = this.groups.get(ref.key);
      if (!g) continue;
      const others = g.members.filter((m) => m.id !== product.id && m.id !== product.duplicateOf && m.duplicateOf !== product.id);
      const stats = this.compute(ref, others, opts);
      if (stats.activeCount >= opts.minComparables || stats.soldCount >= opts.minComparables || stats.verifiedSaleCount >= 2) return stats;
    }
    return null;
  }

  private compute(ref: GroupRef, members: Product[], opts: MarketOptions): MarketStats {
    const active = members.filter((m) => m.status === "active" || m.status === "reserved");
    const prices = active.map((m) => m.price);
    const favs = active.map((m) => m.favourites).filter((f): f is number => f != null);
    const sold = members.filter((m) => m.status === "sold" && m.statusReported);
    const soldPrices = sold.map((m) => m.price);
    const sellers = new Set(active.map((m) => m.sellerId).filter(Boolean));

    // Sell-through within the horizon (cohort method, avoids survivorship bias):
    // only listings whose whole horizon has elapsed AND whose outcome is known count.
    //  - reported sold within the horizon            → sold
    //  - still observed unsold at/after horizon end   → not sold
    //  - otherwise (outcome unknown)                  → excluded
    const horizon = opts.horizonDays * DAY;
    let eligible = 0;
    let soldWithin = 0;
    for (const m of members) {
      if (!m.statusReported) continue;
      const start = m.listedAt ?? m.firstSeenAt;
      if (start + horizon > opts.now) continue;
      const soldAt = m.status === "sold" ? (m.statusChangedAt ?? m.lastSeenAt) : null;
      if (soldAt != null && soldAt - start <= horizon) {
        eligible++;
        soldWithin++;
      } else if (soldAt != null || m.lastSeenAt - start >= horizon) {
        eligible++;
      }
    }
    const verified = this.verifiedSales.get(ref.key) ?? [];
    return {
      groupKey: ref.key,
      level: ref.level,
      levelLabel: ref.label,
      activeCount: active.length,
      sellerCount: sellers.size,
      mean: mean(prices),
      median: median(prices),
      p25: quantile(prices, 0.25),
      p75: quantile(prices, 0.75),
      min: prices.length ? Math.min(...prices) : null,
      max: prices.length ? Math.max(...prices) : null,
      medianFavourites: median(favs),
      totalFavourites: favs.length ? favs.reduce((a, b) => a + b, 0) : null,
      soldCount: sold.length,
      soldMedian: median(soldPrices),
      sellThrough: eligible >= opts.minComparables ? soldWithin / eligible : null,
      sellThroughSample: eligible,
      verifiedSaleCount: verified.length,
      verifiedSaleMedian: median(verified),
      comparableIds: [...active].sort((a, b) => a.price - b.price).slice(0, 60).map((m) => m.id),
    };
  }
}
