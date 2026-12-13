import type { Product, ProductAnalysis } from "@/types";
import { dealScore, type DealScore } from "@/services/ranking/deal";
import { normalizeKey } from "@/utils/text";

/** Filters Vinted's own search doesn't offer, applied to captured listings. */
export interface DealFilters {
  /** "all" or a captured search label such as "Search: levis 501". */
  scope: string;
  minDeal?: number;
  minProfit?: number;
  maxProfit?: number;
  /** Percent below the median of similar listings (0–100). */
  minDiscount?: number;
  minFavourites?: number;
  minFavGain24h?: number;
  minFavPerDay?: number;
  maxAgeHours?: number;
  minSelling?: number;
  /** Comma-separated words; a listing whose title or description contains one is hidden. */
  excludeWords: string;
  hideDamaged: boolean;
  hideReplicas: boolean;
  /** Hide listings without a resale estimate (no profit can be computed). */
  onlyWithEstimate: boolean;
}

export const DEFAULT_DEAL_FILTERS: DealFilters = {
  scope: "all",
  excludeWords: "",
  hideDamaged: true,
  hideReplicas: true,
  onlyWithEstimate: true,
};

export type DealSort = "deal" | "profit" | "discount" | "growth" | "favourites" | "newest" | "cheapest";

export const DEAL_SORT_LABELS: Record<DealSort, string> = {
  deal: "Best deal",
  profit: "Highest net profit",
  discount: "Furthest below similar",
  growth: "Fastest-growing favourites",
  favourites: "Most favourites",
  newest: "Newest",
  cheapest: "Cheapest",
};

/** Words in several Vinted languages. Matched as whole words in title and description. */
export const DAMAGE_WORDS = ["damaged", "defect", "defective", "stain", "stains", "hole", "holes", "broken", "beschadigt", "defekt", "fleck", "flecken", "loch", "tache", "taches", "trou", "abime", "dechire", "roto", "mancha", "agujero", "macchia", "buco", "rotto", "kapot", "vlek", "gat"];
export const REPLICA_WORDS = ["replica", "fake", "rep", "dupe", "inspired", "imitation", "copy", "kopie", "nachbau", "contrefacon"];

export interface DealRow {
  product: Product;
  analysis: ProductAnalysis;
  deal: DealScore;
}

export interface DealPreset {
  label: string;
  hint: string;
  patch: Partial<DealFilters>;
}

/** One-click filter combinations. They only set filters; nothing is saved as a profile. */
export const DEAL_PRESETS: DealPreset[] = [
  { label: "€10+ profit", hint: "Estimated net profit of at least €10", patch: { minProfit: 10 } },
  { label: "€10–20 flips", hint: "Estimated net profit between €10 and €20", patch: { minProfit: 10, maxProfit: 20 } },
  { label: "Fresh & underpriced", hint: "Listed in the last 48 h and 30%+ below similar listings", patch: { maxAgeHours: 48, minDiscount: 30 } },
  { label: "Trending", hint: "Gained 5+ favourites in the last 24 h", patch: { minFavGain24h: 5 } },
  { label: "Wanted", hint: "10+ favourites", patch: { minFavourites: 10 } },
];

/** Keys cleared by "Reset" and counted as active filters (scope and toggles excluded). */
export const NUMERIC_KEYS = ["minDeal", "minProfit", "maxProfit", "minDiscount", "minFavourites", "minFavGain24h", "minFavPerDay", "maxAgeHours", "minSelling"] as const;

function wordSet(p: Product): Set<string> {
  const text = normalizeKey(`${p.title} ${p.description ?? ""}`) ?? "";
  return new Set(text.split(/[^a-z0-9]+/).filter(Boolean));
}

const hasAny = (words: Set<string>, list: string[]) => list.some((w) => words.has(w));

/** A minimum passes only when the metric is known: unknown data never counts as passing. */
const atLeast = (v: number | null | undefined, min: number | undefined) => min == null || (v != null && v >= min);
const atMost = (v: number | null | undefined, max: number | undefined) => max == null || (v != null && v <= max);

export function velocityOf(a: ProductAnalysis): number | null {
  const d = a.demandSignals;
  return d.favouriteVelocityPerDay.value ?? d.favouritesGained24h.value ?? d.favouritesPerDaySinceListing.value;
}

export function applyDealFilters<T extends { product: Product; analysis: ProductAnalysis }>(rows: T[], f: DealFilters): Array<T & { deal: DealScore }> {
  const extra = f.excludeWords
    .split(",")
    .map((w) => normalizeKey(w.trim()) ?? "")
    .filter(Boolean);
  const out: Array<T & { deal: DealScore }> = [];
  for (const r of rows) {
    const { product: p, analysis: a } = r;
    if (a.excluded) continue;
    if (f.scope !== "all" && p.category !== f.scope) continue;
    const deal = dealScore(a);
    if (f.onlyWithEstimate && deal.value == null) continue;
    if (!atLeast(deal.value, f.minDeal)) continue;
    if (!atLeast(a.profit.netProfit, f.minProfit) || !atMost(a.profit.netProfit, f.maxProfit)) continue;
    if (!atLeast(a.discountVsMarket.value == null ? null : a.discountVsMarket.value * 100, f.minDiscount)) continue;
    const d = a.demandSignals;
    if (!atLeast(d.favourites.value, f.minFavourites)) continue;
    if (!atLeast(d.favouritesGained24h.value, f.minFavGain24h)) continue;
    if (!atLeast(velocityOf(a), f.minFavPerDay)) continue;
    if (!atMost(a.listingAgeHours.value, f.maxAgeHours)) continue;
    if (!atLeast(a.scores.sellingLikelihood.value, f.minSelling)) continue;
    if (f.hideDamaged || f.hideReplicas || extra.length) {
      const words = wordSet(p);
      if (f.hideDamaged && hasAny(words, DAMAGE_WORDS)) continue;
      if (f.hideReplicas && hasAny(words, REPLICA_WORDS)) continue;
      if (extra.length) {
        const text = normalizeKey(`${p.title} ${p.description ?? ""}`) ?? "";
        if (extra.some((w) => (w.includes(" ") ? text.includes(w) : words.has(w)))) continue;
      }
    }
    out.push({ ...r, deal });
  }
  return out;
}

type Key = (r: DealRow) => number | null;
const KEYS: Record<DealSort, Key> = {
  deal: (r) => r.deal.value,
  profit: (r) => r.analysis.profit.netProfit,
  discount: (r) => r.analysis.discountVsMarket.value,
  growth: (r) => velocityOf(r.analysis),
  favourites: (r) => r.analysis.demandSignals.favourites.value,
  newest: (r) => r.product.listedAt ?? r.product.firstSeenAt,
  cheapest: (r) => -r.product.price,
};
const TIES: Key[] = [KEYS.deal, KEYS.profit, KEYS.newest];

/** Descending, unknown values last, deterministic on id. */
export function sortDeals<T extends DealRow>(rows: T[], mode: DealSort): T[] {
  const keys = [KEYS[mode], ...TIES];
  return [...rows].sort((a, b) => {
    for (const k of keys) {
      const va = k(a);
      const vb = k(b);
      if (va == null && vb == null) continue;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (va !== vb) return vb - va;
    }
    return a.product.id < b.product.id ? -1 : a.product.id > b.product.id ? 1 : 0;
  });
}

/** Captured-search label for a typed query, matching the extension ("Search: levis 501"). */
export function searchLabel(query: string): string {
  return `Search: ${query.trim().toLowerCase().replace(/\s+/g, " ")}`;
}
