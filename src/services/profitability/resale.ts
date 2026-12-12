import type { MarketStats, ProfitSettings, ResaleEstimate } from "@/types";
import { round } from "@/utils/stats";

const LEVEL_FACTOR = [1, 0.85, 0.65, 0.5];

/**
 * Resale price estimate, in order of preference:
 *  1. Your own override for this product.
 *  2. Median of sale prices you recorded for comparable items (verified, ≥ 2).
 *  3. Median price of comparables the source reported as sold (≥ minComparables).
 *     Note: this is the listing price at the time it was marked sold; the actual
 *     transaction price is not visible to us.
 *  4. Median active asking price of comparables × askingToSaleRatio.
 * Otherwise unavailable: no estimate is invented.
 */
export function estimateResale(market: MarketStats | null, s: ProfitSettings, override?: number): ResaleEstimate {
  if (override != null && override > 0) {
    return { value: override, basis: "user-override", level: null, levelLabel: "Your estimate", sampleSize: 1, confidence: 0.7, note: "Resale price set manually by you." };
  }
  if (!market) {
    return {
      value: null,
      basis: "none",
      level: null,
      levelLabel: "—",
      sampleSize: 0,
      confidence: 0,
      note: `Fewer than ${s.minComparables} comparable listings (same category) in your data, so no resale price can be estimated.`,
    };
  }
  const lf = LEVEL_FACTOR[market.level] ?? 0.5;
  const sizeFactor = (n: number, full: number) => Math.min(1, 0.4 + (0.6 * n) / full);

  if (market.verifiedSaleCount >= 2 && market.verifiedSaleMedian != null) {
    return {
      value: round(market.verifiedSaleMedian, 2),
      basis: "verified-sales",
      level: market.level,
      levelLabel: market.levelLabel,
      sampleSize: market.verifiedSaleCount,
      confidence: round(lf * sizeFactor(market.verifiedSaleCount, 5), 2),
      note: `Median of ${market.verifiedSaleCount} sale prices you recorded for comparable items.`,
    };
  }
  if (market.soldCount >= s.minComparables && market.soldMedian != null) {
    return {
      value: round(market.soldMedian, 2),
      basis: "observed-sales",
      level: market.level,
      levelLabel: market.levelLabel,
      sampleSize: market.soldCount,
      confidence: round(0.9 * lf * sizeFactor(market.soldCount, 10), 2),
      note: `Median last listed price of ${market.soldCount} comparables reported as sold (transaction prices are not visible).`,
    };
  }
  if (market.activeCount >= s.minComparables && market.median != null) {
    return {
      value: round(market.median * s.askingToSaleRatio, 2),
      basis: "active-asking",
      level: market.level,
      levelLabel: market.levelLabel,
      sampleSize: market.activeCount,
      confidence: round(0.75 * lf * sizeFactor(market.activeCount, 10), 2),
      note: `Median asking price of ${market.activeCount} active comparables × ${Math.round(s.askingToSaleRatio * 100)}% (asking-to-sale assumption).`,
    };
  }
  return { value: null, basis: "none", level: market.level, levelLabel: market.levelLabel, sampleSize: 0, confidence: 0, note: "Not enough comparable prices." };
}
