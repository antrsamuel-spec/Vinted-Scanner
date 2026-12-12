/**
 * Analysis output types. Every number carries provenance so the UI can show
 * whether it was observed, derived from observations, or model-estimated.
 */

/**
 * - observed: taken directly from source data.
 * - derived: computed exactly from observed data (e.g. favourites gained between two snapshots).
 * - estimated: produced by a model with assumptions (e.g. resale price).
 * - unavailable: not enough data. The value must not be used.
 */
export type Provenance = "observed" | "derived" | "estimated" | "unavailable";

export interface Metric<T = number> {
  value: T | null;
  provenance: Provenance;
  /** Short human-readable note on how this was obtained. */
  note?: string;
}

export interface ScoreComponent {
  key: string;
  label: string;
  /** 0–100, or null when unavailable. */
  score: number | null;
  weight: number;
  /** Raw input used, already formatted for display. */
  detail: string;
  /** 0–1 reliability of this component's input (1 = verified, lower = weaker evidence). */
  reliability: number;
}

export interface Score {
  /** 0–100, or null when no component is available. */
  value: number | null;
  /** 0–1: how much of the intended evidence was actually available. */
  confidence: number;
  components: ScoreComponent[];
}

export type ResaleBasis = "user-override" | "similar-titles" | "verified-sales" | "observed-sales" | "active-asking" | "none";

/** A listing whose title matches another's (see services/market-analysis/similar.ts). */
export interface SimilarMatch {
  id: string;
  title: string;
  price: number;
  /** Title similarity, 0–1 (1 = same words). */
  similarity: number;
}

export interface ResaleEstimate {
  value: number | null;
  basis: ResaleBasis;
  /** Comparable group level used: 0 = most specific. */
  level: number | null;
  levelLabel: string;
  sampleSize: number;
  confidence: number;
  note: string;
  /** For the similar-titles basis: median asking price of the matches (before markup). */
  similarMedian?: number;
  /** For the similar-titles basis: the closest matches (at most 10). */
  similar?: SimilarMatch[];
}

export interface ProfitBreakdown {
  purchasePrice: number;
  buyerFees: number;
  inboundShipping: number;
  purchaseCost: number;
  resalePrice: number | null;
  sellingFees: number | null;
  outboundShipping: number;
  packaging: number;
  repair: number;
  other: number;
  totalCost: number;
  grossProfit: number | null;
  netProfit: number | null;
  /** net / resale */
  margin: number | null;
  /** net / total cost */
  roi: number | null;
}

export interface MarketStats {
  groupKey: string;
  level: number;
  levelLabel: string;
  activeCount: number;
  sellerCount: number;
  mean: number | null;
  median: number | null;
  p25: number | null;
  p75: number | null;
  min: number | null;
  max: number | null;
  /** Median favourites of active comparables. */
  medianFavourites: number | null;
  totalFavourites: number | null;
  /** Prices of listings with a source-reported sold status. */
  soldCount: number;
  soldMedian: number | null;
  /** Share of tracked comparables reported sold within the horizon. */
  sellThrough: number | null;
  sellThroughSample: number;
  /** Realized sale prices you recorded for comparable items (verified). */
  verifiedSaleCount: number;
  verifiedSaleMedian: number | null;
  /** Active comparable product ids, cheapest first (max 60). */
  comparableIds: string[];
}

export interface DemandSignals {
  favourites: Metric;
  favouritesGained2h: Metric;
  favouritesGained24h: Metric;
  favouriteGrowthPct24h: Metric;
  favouriteVelocityPerDay: Metric;
  favouritesPerDaySinceListing: Metric;
  views: Metric;
  brandPopularity: Metric;
  categoryPopularity: Metric;
}

export type OpportunityTier = "top" | "strong" | "moderate" | "weak" | "poor";

export interface ProductAnalysis {
  productId: string;
  computedAt: number;
  resale: ResaleEstimate;
  profit: ProfitBreakdown;
  market: MarketStats | null;
  demandSignals: DemandSignals;
  /** 1 − price / median comparable price. */
  discountVsMarket: Metric;
  priceDropPct: Metric;
  listingAgeHours: Metric;
  hoursSinceFirstSeen: number;
  qualityScore: number;
  scores: {
    profitability: Score;
    sellingLikelihood: Score;
    demand: Score;
    competition: Score;
    freshness: Score;
  };
  opportunity: Score;
  /** Caps applied to the opportunity score, with reasons. */
  caps: string[];
  tier: OpportunityTier;
  reasons: string[];
  warnings: string[];
  matchedProfileIds: string[];
  matchedRuleIds: string[];
  /** Rule ids whose result could not be determined due to missing data. */
  undeterminedRuleIds: string[];
  highPriority: boolean;
  flagged: boolean;
  excluded: boolean;
  excludedReason?: string;
  /** When a score-history point was last written for this product. */
  historyRecordedAt?: number;
}

export interface ScoreHistoryPoint {
  id?: number;
  productId: string;
  at: number;
  opportunity: number | null;
  sellingLikelihood: number | null;
  demand: number | null;
  netProfit: number | null;
}

export interface MarketSnapshot {
  id?: number;
  groupKey: string;
  at: number;
  activeCount: number;
  median: number | null;
  sellerCount: number;
}
