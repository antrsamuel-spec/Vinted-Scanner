import type { Product } from "@/types";
import { median } from "@/utils/stats";

/**
 * Relative popularity of brands and categories inside YOUR stored data:
 * (median favourites of the brand + 1) / (median favourites overall + 1).
 * 1.0 = average, 2.0 = twice as popular. Requires at least `minItems`
 * listings with a favourite count in the brand/category, and at least 10
 * overall, otherwise it is unavailable.
 */
export interface PopularityIndex {
  brand: Map<string, { ratio: number; n: number }>;
  category: Map<string, { ratio: number; n: number }>;
  globalMedian: number | null;
}

export function buildPopularityIndex(products: Product[], minItems = 3): PopularityIndex {
  const withFavs = products.filter((p) => p.favourites != null && !p.duplicateOf);
  const index: PopularityIndex = { brand: new Map(), category: new Map(), globalMedian: null };
  if (withFavs.length < 10) return index;
  const global = median(withFavs.map((p) => p.favourites as number)) ?? 0;
  index.globalMedian = global;
  const group = (key: (p: Product) => string | undefined) => {
    const m = new Map<string, number[]>();
    for (const p of withFavs) {
      const k = key(p);
      if (!k) continue;
      const list = m.get(k) ?? [];
      list.push(p.favourites as number);
      m.set(k, list);
    }
    const out = new Map<string, { ratio: number; n: number }>();
    for (const [k, list] of m) {
      if (list.length < minItems) continue;
      out.set(k, { ratio: ((median(list) ?? 0) + 1) / (global + 1), n: list.length });
    }
    return out;
  };
  index.brand = group((p) => p.brandKey);
  index.category = group((p) => p.categoryKey);
  return index;
}
