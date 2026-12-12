import type { DemandSignals, MarketStats, Metric, ProfitBreakdown, ProfitSettings, ResaleEstimate, Score, ScoreComponent } from "@/types";
import { clamp, logScore, round, saturate } from "@/utils/stats";
import { formatHours, formatMoney, formatNumber, formatPct } from "@/utils/format";

/**
 * Generic weighted aggregation used by every score.
 *
 *   value      = Σ wᵢ·rᵢ·sᵢ / Σ wᵢ·rᵢ   over available components
 *   confidence = Σ wᵢ·rᵢ / Σ wᵢ          over ALL components
 *
 * Unavailable components (score null) contribute nothing to the value and
 * reduce confidence. Weights are therefore redistributed proportionally
 * among the available evidence, and the loss is reported as lower confidence.
 */
export function aggregate(components: ScoreComponent[]): Score {
  const totalWeight = components.reduce((a, c) => a + c.weight, 0);
  let num = 0;
  let den = 0;
  for (const c of components) {
    if (c.score == null) continue;
    const w = c.weight * c.reliability;
    num += w * c.score;
    den += w;
  }
  return {
    value: den > 0 ? round(num / den, 1) : null,
    confidence: totalWeight > 0 ? round(den / totalWeight, 3) : 0,
    components,
  };
}

const comp = (key: string, label: string, weight: number, score: number | null, detail: string, reliability = 1): ScoreComponent => ({
  key,
  label,
  weight,
  score: score == null ? null : round(clamp(score), 1),
  detail,
  reliability: score == null ? 0 : reliability,
});

/** Profitability: rewards net profit, margin and ROI relative to YOUR targets. */
export function profitabilityScore(profit: ProfitBreakdown, resale: ResaleEstimate, s: ProfitSettings): Score {
  const rel = resale.confidence;
  const net = profit.netProfit;
  const profitScale = 1.5 * Math.max(1, s.minProfit);
  return aggregate([
    comp(
      "net_profit",
      "Net profit",
      50,
      net == null ? null : saturate(net, profitScale),
      net == null ? "No resale estimate" : `${formatMoney(net)} (target ${formatMoney(s.minProfit)})`,
      rel,
    ),
    comp(
      "margin",
      "Profit margin",
      25,
      profit.margin == null ? null : (Math.max(0, profit.margin) / Math.max(0.01, 2 * s.minMargin)) * 100,
      profit.margin == null ? "—" : `${formatPct(profit.margin)} (target ${formatPct(s.minMargin)})`,
      rel,
    ),
    comp(
      "roi",
      "Return on investment",
      25,
      profit.roi == null ? null : (Math.max(0, profit.roi) / Math.max(0.01, 2 * s.minRoi)) * 100,
      profit.roi == null ? "—" : `${formatPct(profit.roi)} (target ${formatPct(s.minRoi)})`,
      rel,
    ),
  ]);
}

function bestVelocity(d: DemandSignals): { value: number; label: string; reliability: number } | null {
  if (d.favouriteVelocityPerDay.value != null) return { value: d.favouriteVelocityPerDay.value, label: "observed while tracking", reliability: 1 };
  if (d.favouritesGained24h.value != null) return { value: d.favouritesGained24h.value, label: "verified last 24h", reliability: 1 };
  if (d.favouritesPerDaySinceListing.value != null) return { value: d.favouritesPerDaySinceListing.value, label: "average since listing", reliability: 0.75 };
  return null;
}

/** Demand: how much buyer interest the item and its market attract. */
export function demandScore(d: DemandSignals, market: MarketStats | null): Score {
  const v = bestVelocity(d);
  const st = market?.sellThrough ?? null;
  return aggregate([
    comp("favourites", "Favourites", 30, d.favourites.value == null ? null : logScore(d.favourites.value, 100), d.favourites.value == null ? "Not provided" : formatNumber(d.favourites.value)),
    comp(
      "velocity",
      "Engagement velocity",
      35,
      v == null ? null : logScore(v.value, 25),
      v == null ? "Needs repeated observations or a listing date" : `${formatNumber(v.value, 1)} fav/day (${v.label})`,
      v?.reliability ?? 0,
    ),
    comp(
      "brand",
      "Brand popularity",
      15,
      d.brandPopularity.value == null ? null : 50 * d.brandPopularity.value,
      d.brandPopularity.value == null ? "Not enough brand data" : `${formatNumber(d.brandPopularity.value, 2)}× average`,
    ),
    comp(
      "category",
      "Category popularity",
      10,
      d.categoryPopularity.value == null ? null : 50 * d.categoryPopularity.value,
      d.categoryPopularity.value == null ? "Not enough category data" : `${formatNumber(d.categoryPopularity.value, 2)}× average`,
    ),
    comp("sell_through", "Comparable sell-through", 10, st == null ? null : st * 200, st == null ? "No reported sold statuses" : formatPct(st)),
  ]);
}

/** Low-competition attractiveness: HIGH = little competing supply (good for you). */
export function competitionScore(market: MarketStats | null, discount: Metric): Score {
  const m = market;
  return aggregate([
    comp(
      "supply",
      "Comparable supply",
      40,
      m == null ? null : 100 * Math.exp(-m.activeCount / 25),
      m == null ? "No comparable market" : `${m.activeCount} active comparables`,
      m ? 0.8 : 0,
    ),
    comp(
      "sellers",
      "Competing sellers",
      15,
      m == null || m.sellerCount === 0 ? null : 100 * Math.exp(-m.sellerCount / 20),
      m == null || m.sellerCount === 0 ? "Seller ids not provided" : `${m.sellerCount} distinct sellers`,
      0.8,
    ),
    comp(
      "interest",
      "Interest per competing listing",
      25,
      m?.medianFavourites == null ? null : logScore(m.medianFavourites, 40),
      m?.medianFavourites == null ? "No favourite data for comparables" : `median ${formatNumber(m.medianFavourites, 1)} favourites`,
    ),
    comp(
      "price_position",
      "Price position",
      20,
      discount.value == null ? null : 50 + discount.value * 125,
      discount.value == null ? "No comparable prices" : `${formatPct(discount.value, 0)} vs. median`,
    ),
  ]);
}

export interface SellingInput {
  demand: Score;
  competition: Score;
  market: MarketStats | null;
  profit: ProfitBreakdown;
  resale: ResaleEstimate;
  minProfit: number;
  quality: number;
  horizonDays: number;
}

/**
 * Estimated selling likelihood (0–100): how likely the item is to resell
 * within the horizon if you re-list it around the estimated resale price.
 * This is a heuristic score, NOT a calibrated probability.
 */
export function sellingLikelihoodScore(i: SellingInput): Score {
  const st = i.market?.sellThrough ?? null;
  let headroom: number | null = null;
  if (i.profit.resalePrice != null && i.profit.resalePrice > 0 && i.profit.sellingFees != null) {
    const breakEven = i.profit.totalCost + i.profit.sellingFees + i.minProfit;
    headroom = (i.profit.resalePrice - breakEven) / i.profit.resalePrice;
  }
  return aggregate([
    comp("demand", "Demand", 35, i.demand.value, i.demand.value == null ? "Unavailable" : `${Math.round(i.demand.value)}/100`, i.demand.confidence),
    comp(
      "sell_through",
      `Sold within ${i.horizonDays}d (comparables)`,
      20,
      st == null ? null : st * 150,
      st == null ? "No reported sold statuses" : `${formatPct(st)} of ${i.market?.sellThroughSample} tracked`,
    ),
    comp(
      "headroom",
      "Pricing headroom",
      20,
      headroom == null ? null : 50 + (headroom / 0.3) * 50,
      headroom == null ? "No resale estimate" : `${formatPct(headroom)} room to undercut while keeping min. profit`,
      i.resale.confidence,
    ),
    comp(
      "competition",
      "Low competition",
      15,
      i.competition.value,
      i.competition.value == null ? "Unavailable" : `${Math.round(i.competition.value)}/100`,
      i.competition.confidence,
    ),
    comp("quality", "Item information completeness", 10, i.quality, `${i.quality}/100`),
  ]);
}

/** Freshness: exponential decay with a configurable half-life. */
export function freshnessScore(listingAgeHours: Metric, hoursSinceFirstSeen: number, halfLifeHours: number): Score {
  const decay = (h: number) => 100 * Math.pow(0.5, h / Math.max(1, halfLifeHours));
  if (listingAgeHours.value != null) {
    return aggregate([comp("age", "Listing age", 100, decay(listingAgeHours.value), formatHours(listingAgeHours.value))]);
  }
  // Listing date unknown: time since first seen is only a lower bound on age, so evidence is weak.
  return aggregate([comp("age", "Time since first seen (listing date unknown)", 100, decay(hoursSinceFirstSeen), formatHours(hoursSinceFirstSeen), 0.4)]);
}
