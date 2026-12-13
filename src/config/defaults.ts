import type { AppSettings, ProfileFilters, SearchProfile } from "@/types";
import { newId } from "@/utils/id";

export const DEFAULT_SETTINGS: AppSettings = {
  id: "app",
  general: {
    currency: "EUR",
    country: "",
    locale: "en-GB",
    theme: "dark",
    landingPage: "/",
    vintedDomain: "",
    searchPages: 3,
  },
  profit: {
    // Vinted-style buyer protection fee (fixed + percentage); edit to your market.
    buyerFeeFixed: 0.7,
    buyerFeePct: 0.05,
    inboundShipping: 3.5,
    sellingFeePct: 0,
    sellingFeeFixed: 0,
    outboundShipping: 0,
    packaging: 0.5,
    repair: 0,
    other: 0,
    minProfit: 10,
    minMargin: 0.3,
    minRoi: 0.5,
    askingToSaleRatio: 0.9,
    minComparables: 3,
    resaleMethod: "similar-titles",
    similarMarkup: 0.1,
    titleSimilarity: 0.7,
  },
  ranking: {
    weights: {
      profitability: 30,
      sellingLikelihood: 30,
      demand: 20,
      competition: 10,
      freshness: 10,
    },
    uncertaintyPrior: 25,
    fullEvidenceAt: 0.75,
    minSellingLikelihood: 0,
    minConfidence: 0,
    defaultSort: "opportunity",
    sellingHorizonDays: 14,
    freshnessHalfLifeHours: 48,
    hideDuplicates: true,
    hideUnavailable: true,
  },
  scanner: {
    intervalMinutes: 5,
    enabled: false,
    feedUrl: (import.meta.env?.VITE_DEFAULT_FEED_URL as string | undefined) ?? "",
    feedEnabled: false,
  },
  notifications: {
    enabled: {
      rule_match: true,
      score_threshold: true,
      price_drop: true,
      engagement_spike: true,
      saved_change: true,
      unavailable: true,
    },
    scoreThreshold: 75,
    priceDropPct: 0.1,
    engagementPerDay: 10,
    savedScoreDelta: 10,
  },
  updatedAt: 0,
};

export const EMPTY_FILTERS: ProfileFilters = {
  keywords: [],
  excludeKeywords: [],
  brands: [],
  categories: [],
  subcategories: [],
  sizes: [],
  conditions: [],
  colours: [],
  materials: [],
  genders: [],
  locations: [],
};

export const PROFILE_COLOURS = ["#34d399", "#60a5fa", "#f59e0b", "#f472b6", "#a78bfa", "#22d3ee", "#fb7185", "#a3e635"];

export function createProfile(partial: Partial<SearchProfile> = {}): SearchProfile {
  const now = Date.now();
  return {
    id: newId("prf"),
    name: "New profile",
    colour: PROFILE_COLOURS[0],
    active: true,
    filters: { ...EMPTY_FILTERS },
    advanced: { kind: "group", id: newId("g"), combinator: "AND", children: [] },
    requirements: {},
    sortMode: "opportunity",
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

/** Deep-merge stored settings over defaults so new settings keys survive upgrades. */
export function withDefaults(stored: Partial<AppSettings> | undefined): AppSettings {
  const d = DEFAULT_SETTINGS;
  if (!stored) return structuredClone(d);
  return {
    id: "app",
    general: { ...d.general, ...stored.general },
    profit: { ...d.profit, ...stored.profit },
    ranking: {
      ...d.ranking,
      ...stored.ranking,
      weights: { ...d.ranking.weights, ...stored.ranking?.weights },
    },
    scanner: { ...d.scanner, ...stored.scanner },
    notifications: {
      ...d.notifications,
      ...stored.notifications,
      enabled: { ...d.notifications.enabled, ...stored.notifications?.enabled },
    },
    updatedAt: stored.updatedAt ?? 0,
  };
}
