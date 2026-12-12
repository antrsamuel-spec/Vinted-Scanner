import type {
  AppSettings,
  CustomRule,
  Metric,
  OpportunityWeights,
  Product,
  ProductAnalysis,
  ProductSnapshot,
  SavedProduct,
  SearchProfile,
} from "@/types";
import { MarketIndex, type MarketOptions } from "@/services/market-analysis/comparables";
import { buildPopularityIndex, type PopularityIndex } from "@/services/market-analysis/popularity";
import { calculateProfit } from "@/services/profitability/profit";
import { estimateResale } from "@/services/profitability/resale";
import { computeDemandSignals, listingQuality } from "@/services/ranking/signals";
import { competitionScore, demandScore, freshnessScore, profitabilityScore, sellingLikelihoodScore } from "@/services/ranking/scores";
import { computeOpportunity, tierOf } from "@/services/ranking/opportunity";
import { explain } from "@/services/ranking/explain";
import { evaluateRule } from "@/services/rules/evaluate";
import { matchProfile } from "@/services/rules/profiles";
import type { MetricContext } from "@/services/rules/metrics";

const HOUR = 3_600_000;

export interface AnalysisContext {
  settings: AppSettings;
  now: number;
  market: MarketIndex;
  marketOptions: MarketOptions;
  popularity: PopularityIndex;
  saved: Map<string, SavedProduct>;
  profiles: SearchProfile[];
  rules: CustomRule[];
}

export interface AnalysisInput {
  products: Product[];
  snapshotsByProduct: Map<string, ProductSnapshot[]>;
  saved: SavedProduct[];
  profiles: SearchProfile[];
  rules: CustomRule[];
  settings: AppSettings;
  now: number;
}

export function buildContext(input: AnalysisInput): AnalysisContext {
  const byId = new Map(input.products.map((p) => [p.id, p]));
  const verifiedSales = input.saved
    .filter((s) => s.status === "sold" && s.actualSalePrice != null && byId.has(s.productId))
    .map((s) => ({ product: byId.get(s.productId)!, salePrice: s.actualSalePrice! }));
  return {
    settings: input.settings,
    now: input.now,
    market: new MarketIndex(input.products, verifiedSales),
    marketOptions: { minComparables: input.settings.profit.minComparables, horizonDays: input.settings.ranking.sellingHorizonDays, now: input.now },
    popularity: buildPopularityIndex(input.products),
    saved: new Map(input.saved.map((s) => [s.productId, s])),
    profiles: input.profiles,
    rules: input.rules,
  };
}

/** Analyse one product. Pure and deterministic for a given context. */
export function analyzeProduct(product: Product, snapshots: ProductSnapshot[], ctx: AnalysisContext): ProductAnalysis {
  const { settings, now } = ctx;
  const ps = settings.profit;
  const saved = ctx.saved.get(product.id);
  const market = ctx.market.statsFor(product, ctx.marketOptions);
  const resale = estimateResale(market, ps, saved?.resaleOverride);
  const profit = calculateProfit({ price: product.price, shippingPrice: product.shippingPrice, resalePrice: resale.value }, ps);
  const demandSignals = computeDemandSignals(product, snapshots, ctx.popularity, now);

  const discountVsMarket: Metric =
    market?.median != null && market.median > 0
      ? { value: 1 - product.price / market.median, provenance: "derived", note: `vs. median of ${market.activeCount} comparables` }
      : { value: null, provenance: "unavailable", note: "No comparable market" };

  let priceDropPct: Metric = { value: null, provenance: "unavailable", note: "Needs an original price or repeated observations." };
  if (product.originalPrice != null && product.originalPrice > 0) {
    priceDropPct = { value: Math.max(0, 1 - product.price / product.originalPrice), provenance: "observed", note: "vs. original price from source" };
  } else if (product.observationCount >= 2 && product.firstObservedPrice > 0) {
    priceDropPct = { value: Math.max(0, 1 - product.price / product.firstObservedPrice), provenance: "derived", note: "vs. first observed price" };
  }

  const listingAgeHours: Metric =
    product.listedAt != null
      ? { value: Math.max(0, (now - product.listedAt) / HOUR), provenance: "observed" }
      : { value: null, provenance: "unavailable", note: "Listing date not provided by the source." };
  const hoursSinceFirstSeen = Math.max(0, (now - product.firstSeenAt) / HOUR);
  const qualityScore = listingQuality(product);

  const profitability = profitabilityScore(profit, resale, ps);
  const demand = demandScore(demandSignals, market);
  const competition = competitionScore(market, discountVsMarket);
  const sellingLikelihood = sellingLikelihoodScore({
    demand,
    competition,
    market,
    profit,
    resale,
    minProfit: ps.minProfit,
    quality: qualityScore,
    horizonDays: settings.ranking.sellingHorizonDays,
  });
  const freshness = freshnessScore(listingAgeHours, hoursSinceFirstSeen, settings.ranking.freshnessHalfLifeHours);
  const scores = { profitability, sellingLikelihood, demand, competition, freshness };
  const { score: opportunity, caps } = computeOpportunity({
    scores,
    netProfit: profit.netProfit,
    minProfit: ps.minProfit,
    weights: settings.ranking.weights,
    prior: settings.ranking.uncertaintyPrior,
  });

  let excludedReason: string | undefined;
  if (settings.ranking.hideDuplicates && product.duplicateOf) excludedReason = "Duplicate of another listing";
  else if (settings.ranking.hideUnavailable && product.status !== "active" && product.status !== "reserved") excludedReason = `Listing ${product.status}`;
  else if (saved?.status === "ignored") excludedReason = "Ignored by you";

  const draft = {
    productId: product.id,
    computedAt: now,
    resale,
    profit,
    market,
    demandSignals,
    discountVsMarket,
    priceDropPct,
    listingAgeHours,
    hoursSinceFirstSeen,
    qualityScore,
    scores,
    opportunity,
    caps,
    tier: tierOf(opportunity.value),
    matchedProfileIds: [] as string[],
    matchedRuleIds: [] as string[],
    undeterminedRuleIds: [] as string[],
    highPriority: false,
    flagged: false,
    excluded: excludedReason != null,
    excludedReason,
  };

  // Profiles and rules are evaluated after scoring so rules can reference scores.
  const mctx: MetricContext = { product, analysis: draft, now };
  const effectiveShipping = product.shippingPrice ?? ps.inboundShipping;
  for (const profile of ctx.profiles) {
    if (!profile.active) continue;
    if (matchProfile(profile, mctx, effectiveShipping) === true) draft.matchedProfileIds.push(profile.id);
  }
  for (const rule of ctx.rules) {
    if (!rule.enabled) continue;
    if (rule.profileId && !draft.matchedProfileIds.includes(rule.profileId)) continue;
    const r = evaluateRule(rule, mctx);
    if (r.result === true) {
      draft.matchedRuleIds.push(rule.id);
      if (rule.actions.markHighPriority) draft.highPriority = true;
      if (rule.actions.addToOpportunities) draft.flagged = true;
    } else if (r.result === "unknown") draft.undeterminedRuleIds.push(rule.id);
  }
  const { reasons, warnings } = explain(product, draft, ps, settings.ranking.sellingHorizonDays);
  for (const cap of caps) warnings.push(cap);
  return { ...draft, reasons, warnings };
}

export function analyzeAll(input: AnalysisInput): { analyses: ProductAnalysis[]; context: AnalysisContext } {
  const context = buildContext(input);
  const analyses = input.products.map((p) => analyzeProduct(p, input.snapshotsByProduct.get(p.id) ?? [], context));
  return { analyses, context };
}

/** Re-weight an existing analysis (e.g. for a profile's weight override) without recomputing inputs. */
export function reweight(a: ProductAnalysis, weights: OpportunityWeights, settings: AppSettings): ProductAnalysis {
  const { score, caps } = computeOpportunity({
    scores: a.scores,
    netProfit: a.profit.netProfit,
    minProfit: settings.profit.minProfit,
    weights,
    prior: settings.ranking.uncertaintyPrior,
  });
  return { ...a, opportunity: score, caps, tier: tierOf(score.value) };
}
