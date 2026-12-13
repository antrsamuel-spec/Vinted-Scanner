import type { ProductCondition } from "./product";
import type { RuleGroup } from "./rules";

export type SortMode =
  | "opportunity"
  | "net_profit"
  | "margin"
  | "selling_likelihood"
  | "demand"
  | "favourite_growth"
  | "low_competition"
  | "newest"
  | "discount"
  | "confidence";

export interface OpportunityWeights {
  profitability: number;
  sellingLikelihood: number;
  demand: number;
  competition: number;
  freshness: number;
}

export interface ProfitSettings {
  /** Fixed buyer-protection / service fee paid when buying. */
  buyerFeeFixed: number;
  /** Percentage buyer fee, as a fraction (0.05 = 5%). */
  buyerFeePct: number;
  /** Default inbound shipping if the listing does not state it. */
  inboundShipping: number;
  /** Fee charged to you when you resell, as a fraction. */
  sellingFeePct: number;
  sellingFeeFixed: number;
  /** Shipping you pay as seller (0 when the buyer pays). */
  outboundShipping: number;
  packaging: number;
  repair: number;
  other: number;
  minProfit: number;
  minMargin: number;
  minRoi: number;
  /** Ratio applied to active asking prices to approximate achievable sale price. */
  askingToSaleRatio: number;
  /** Minimum comparables required for a resale estimate. */
  minComparables: number;
  /**
   * How the resale price is estimated from market data:
   * - "similar-titles": median price of listings with the same/similar title, plus `similarMarkup`
   * - "comparables": brand/category/condition groups (sold prices, else asking × askingToSaleRatio)
   * Either way, falls back to the other data when there are not enough matches.
   */
  resaleMethod: "similar-titles" | "comparables";
  /** Added on top of the similar-title median, as a fraction (0.1 = +10%). */
  similarMarkup: number;
  /** Minimum title similarity (0–1) for a listing to count as similar. */
  titleSimilarity: number;
}

export interface RankingSettings {
  weights: OpportunityWeights;
  /** Score assigned to missing evidence when shrinking toward the prior. */
  uncertaintyPrior: number;
  /**
   * Evidence completeness (overall confidence) that counts as complete for the
   * pull toward the prior. Evidence is never 100% complete in practice, so
   * without this even ideal listings could not reach the top of the scale.
   */
  fullEvidenceAt: number;
  minSellingLikelihood: number;
  minConfidence: number;
  defaultSort: SortMode;
  /** Horizon for the selling-likelihood estimate, in days. */
  sellingHorizonDays: number;
  /** Half-life for freshness decay, in hours. */
  freshnessHalfLifeHours: number;
  hideDuplicates: boolean;
  hideUnavailable: boolean;
}

export type ScanInterval = 1 | 5 | 15 | 30 | 60;

export interface ScannerSettings {
  intervalMinutes: ScanInterval;
  /** Persisted so the scanner resumes after reload. */
  enabled: boolean;
  feedUrl: string;
  feedEnabled: boolean;
}

export type NotificationType =
  | "rule_match"
  | "score_threshold"
  | "price_drop"
  | "engagement_spike"
  | "saved_change"
  | "unavailable";

export interface NotificationSettings {
  enabled: Record<NotificationType, boolean>;
  scoreThreshold: number;
  /** Minimum price drop (fraction) to notify. */
  priceDropPct: number;
  /** Favourites per day (observed) to count as a spike. */
  engagementPerDay: number;
  /** Change in opportunity score on a saved product to notify. */
  savedScoreDelta: number;
}

export interface GeneralSettings {
  currency: string;
  country: string;
  locale: string;
  theme: "dark" | "light" | "system";
  landingPage: "/" | "/scanner" | "/saved" | "/analytics";
  /** Vinted site used for search links, e.g. "www.vinted.de". Empty until chosen. */
  vintedDomain: string;
  /** Result pages "Run my searches" captures per profile (1–5). */
  searchPages: number;
}

export interface AppSettings {
  id: "app";
  general: GeneralSettings;
  profit: ProfitSettings;
  ranking: RankingSettings;
  scanner: ScannerSettings;
  notifications: NotificationSettings;
  updatedAt: number;
}

export interface ProfileFilters {
  /** Text searched on Vinted by "Run my searches". Empty: built from keywords (+ a single brand). */
  searchText?: string;
  keywords: string[];
  excludeKeywords: string[];
  brands: string[];
  categories: string[];
  subcategories: string[];
  sizes: string[];
  conditions: ProductCondition[];
  colours: string[];
  materials: string[];
  genders: string[];
  locations: string[];
  priceMin?: number;
  priceMax?: number;
  maxShipping?: number;
  maxListingAgeHours?: number;
}

export interface ProfileRequirements {
  minNetProfit?: number;
  minMargin?: number;
  minRoi?: number;
  minSellingLikelihood?: number;
  minOpportunity?: number;
}

export interface SearchProfile {
  id: string;
  name: string;
  colour: string;
  active: boolean;
  filters: ProfileFilters;
  /** Advanced conditions that must also be true. */
  advanced: RuleGroup;
  requirements: ProfileRequirements;
  /** Optional weight override for products matched by this profile. */
  weightsOverride?: OpportunityWeights;
  sortMode: SortMode;
  createdAt: number;
  updatedAt: number;
}
