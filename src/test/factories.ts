import type { AppSettings, Product, ProductAnalysis, ProductSnapshot, Score } from "@/types";
import { DEFAULT_SETTINGS } from "@/config/defaults";
import { normalizeKey } from "@/utils/text";

export const NOW = Date.UTC(2026, 11, 12, 12, 0, 0);
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export function settings(patch: (s: AppSettings) => void = () => {}): AppSettings {
  const s = structuredClone(DEFAULT_SETTINGS);
  patch(s);
  return s;
}

let counter = 0;
export function product(p: Partial<Product> = {}): Product {
  counter++;
  const brand = p.brand ?? "Acme";
  const category = p.category ?? "Jeans";
  return {
    id: p.id ?? `test:${counter}`,
    platform: "test",
    externalId: String(counter),
    fingerprint: `fp${counter}`,
    title: `Item ${counter}`,
    brand,
    brandKey: normalizeKey(brand),
    category,
    categoryKey: normalizeKey(category),
    condition: "very_good",
    price: 20,
    currency: "EUR",
    favourites: 10,
    views: null,
    images: ["https://example.com/a.jpg"],
    sellerId: `s${counter}`,
    status: "active",
    statusReported: true,
    firstSeenAt: NOW - DAY,
    lastSeenAt: NOW,
    observationCount: 1,
    source: "import-json",
    firstObservedPrice: p.price ?? 20,
    priceChangeCount: 0,
    ...p,
  };
}

export function snap(productId: string, at: number, favourites: number | null, price = 20): ProductSnapshot {
  return { productId, observedAt: at, favourites, price, views: null, status: "active", source: "import-json" };
}

export function score(value: number | null, confidence = 1): Score {
  return { value, confidence, components: [] };
}

/** Minimal analysis object for ranking tests. */
export function analysis(id: string, o: { opp: number | null; net?: number | null; sell?: number | null; demand?: number | null; conf?: number }): ProductAnalysis {
  const metric = { value: null, provenance: "unavailable" as const };
  return {
    productId: id,
    computedAt: NOW,
    resale: { value: null, basis: "none", level: null, levelLabel: "", sampleSize: 0, confidence: 0, note: "" },
    profit: {
      purchasePrice: 0, buyerFees: 0, inboundShipping: 0, purchaseCost: 0, resalePrice: null, sellingFees: null,
      outboundShipping: 0, packaging: 0, repair: 0, other: 0, totalCost: 0, grossProfit: null,
      netProfit: o.net ?? null, margin: null, roi: null,
    },
    market: null,
    demandSignals: {
      favourites: metric, favouritesGained2h: metric, favouritesGained24h: metric, favouriteGrowthPct24h: metric,
      favouriteVelocityPerDay: metric, favouritesPerDaySinceListing: metric, views: metric, brandPopularity: metric, categoryPopularity: metric,
    },
    discountVsMarket: metric,
    priceDropPct: metric,
    listingAgeHours: metric,
    hoursSinceFirstSeen: 0,
    qualityScore: 50,
    scores: {
      profitability: score(null),
      sellingLikelihood: score(o.sell ?? null),
      demand: score(o.demand ?? null),
      competition: score(null),
      freshness: score(null),
    },
    opportunity: score(o.opp, o.conf ?? 1),
    caps: [],
    tier: "moderate",
    reasons: [],
    warnings: [],
    matchedProfileIds: [],
    matchedRuleIds: [],
    undeterminedRuleIds: [],
    highPriority: false,
    flagged: false,
    excluded: false,
  };
}
