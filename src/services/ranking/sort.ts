import type { Product, ProductAnalysis, SortMode } from "@/types";

export interface RankedRow {
  product: Product;
  analysis: ProductAnalysis;
}

export const SORT_LABELS: Record<SortMode, string> = {
  opportunity: "Best overall opportunity",
  net_profit: "Highest net profit",
  margin: "Highest profit margin",
  selling_likelihood: "Highest selling likelihood",
  demand: "Highest demand",
  favourite_growth: "Fastest-growing favourites",
  low_competition: "Lowest competition",
  newest: "Newest listings",
  discount: "Biggest discount vs. market",
  confidence: "Highest confidence",
};

type Key = (r: RankedRow) => number | null;

/** Scores compared at one-decimal precision so tie-breakers apply to practical ties. */
const r1 = (v: number | null | undefined) => (v == null ? null : Math.round(v * 10) / 10);

const KEYS = {
  opportunity: (r) => r1(r.analysis.opportunity.value),
  netProfit: (r) => r.analysis.profit.netProfit,
  margin: (r) => r.analysis.profit.margin,
  selling: (r) => r1(r.analysis.scores.sellingLikelihood.value),
  demand: (r) => r1(r.analysis.scores.demand.value),
  confidence: (r) => r.analysis.opportunity.confidence,
  newest: (r) => r.product.listedAt ?? r.product.firstSeenAt,
  growth: (r) =>
    r.analysis.demandSignals.favouriteVelocityPerDay.value ??
    r.analysis.demandSignals.favouritesGained24h.value ??
    r.analysis.demandSignals.favouritesPerDaySinceListing.value,
  competition: (r) => r1(r.analysis.scores.competition.value),
  discount: (r) => r.analysis.discountVsMarket.value,
} satisfies Record<string, Key>;

/** Default tie-breakers: net profit, selling likelihood, demand, confidence, newest. */
const TIE_BREAKERS: Key[] = [KEYS.netProfit, KEYS.selling, KEYS.demand, KEYS.confidence, KEYS.newest];

const PRIMARY: Record<SortMode, Key[]> = {
  opportunity: [KEYS.opportunity, ...TIE_BREAKERS],
  net_profit: [KEYS.netProfit, KEYS.opportunity, ...TIE_BREAKERS],
  margin: [KEYS.margin, KEYS.opportunity, ...TIE_BREAKERS],
  selling_likelihood: [KEYS.selling, KEYS.opportunity, ...TIE_BREAKERS],
  demand: [KEYS.demand, KEYS.opportunity, ...TIE_BREAKERS],
  favourite_growth: [KEYS.growth, KEYS.opportunity, ...TIE_BREAKERS],
  low_competition: [KEYS.competition, KEYS.opportunity, ...TIE_BREAKERS],
  newest: [KEYS.newest, KEYS.opportunity, ...TIE_BREAKERS],
  discount: [KEYS.discount, KEYS.opportunity, ...TIE_BREAKERS],
  confidence: [KEYS.confidence, KEYS.opportunity, ...TIE_BREAKERS],
};

/** Descending, unavailable values last; final tie-break on id for determinism. */
export function compareRows(mode: SortMode) {
  const keys = PRIMARY[mode];
  return (a: RankedRow, b: RankedRow): number => {
    for (const key of keys) {
      const va = key(a);
      const vb = key(b);
      if (va == null && vb == null) continue;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (va !== vb) return vb - va;
    }
    return a.product.id < b.product.id ? -1 : a.product.id > b.product.id ? 1 : 0;
  };
}

export function sortRows<T extends RankedRow>(rows: T[], mode: SortMode): T[] {
  return [...rows].sort(compareRows(mode));
}

export interface RankFilters {
  minOpportunity?: number;
  minSellingLikelihood?: number;
  minNetProfit?: number;
  minConfidence?: number;
  minDemand?: number;
}

/** A row with an unavailable metric does NOT pass a minimum on that metric. */
export function passesRankFilters(r: RankedRow, f: RankFilters): boolean {
  const a = r.analysis;
  const ok = (v: number | null, min?: number) => min == null || min <= 0 || (v != null && v >= min);
  return (
    ok(a.opportunity.value, f.minOpportunity) &&
    ok(a.scores.sellingLikelihood.value, f.minSellingLikelihood) &&
    ok(a.profit.netProfit, f.minNetProfit) &&
    ok(a.opportunity.confidence * 100, f.minConfidence) &&
    ok(a.scores.demand.value, f.minDemand)
  );
}
