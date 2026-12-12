import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { db } from "@/database/db";
import type { Product, ProductAnalysis, SavedProduct } from "@/types";
import type { RankedRow } from "@/services/ranking/sort";

export interface Row extends RankedRow {
  saved?: SavedProduct;
}

/** All products joined with their latest analysis and saved state. Re-renders on any change. */
export function useRows(): { rows: Row[]; loading: boolean; byId: Map<string, Row> } {
  const data = useLiveQuery(async () => {
    const [products, analyses, saved] = await Promise.all([db.products.toArray(), db.analyses.toArray(), db.saved.toArray()]);
    return { products, analyses, saved };
  }, []);
  return useMemo(() => {
    if (!data) return { rows: [], loading: true, byId: new Map() };
    const aMap = new Map<string, ProductAnalysis>(data.analyses.map((a) => [a.productId, a]));
    const sMap = new Map<string, SavedProduct>(data.saved.map((s) => [s.productId, s]));
    const rows: Row[] = [];
    for (const p of data.products as Product[]) {
      const analysis = aMap.get(p.id);
      if (analysis) rows.push({ product: p, analysis, saved: sMap.get(p.id) });
    }
    return { rows, loading: false, byId: new Map(rows.map((r) => [r.product.id, r])) };
  }, [data]);
}

export interface FilterOptions {
  brands: Array<{ value: string; count: number }>;
  categories: Array<{ value: string; count: number }>;
  subcategories: Array<{ value: string; count: number }>;
  sizes: Array<{ value: string; count: number }>;
  colours: Array<{ value: string; count: number }>;
  materials: Array<{ value: string; count: number }>;
  genders: Array<{ value: string; count: number }>;
  locations: Array<{ value: string; count: number }>;
  statuses: Array<{ value: string; count: number }>;
}

/** Distinct values present in stored data, so filters are never hardcoded. */
export function useFilterOptions(): FilterOptions {
  const products = useLiveQuery(() => db.products.toArray(), [], [] as Product[]);
  return useMemo(() => {
    const count = (get: (p: Product) => string | undefined) => {
      const m = new Map<string, number>();
      for (const p of products) {
        const v = get(p);
        if (v) m.set(v, (m.get(v) ?? 0) + 1);
      }
      return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([value, n]) => ({ value, count: n }));
    };
    return {
      brands: count((p) => p.brand),
      categories: count((p) => p.category),
      subcategories: count((p) => p.subcategory),
      sizes: count((p) => p.size),
      colours: count((p) => p.colour),
      materials: count((p) => p.material),
      genders: count((p) => p.gender),
      locations: count((p) => p.location),
      statuses: count((p) => p.status),
    };
  }, [products]);
}
