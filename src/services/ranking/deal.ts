import type { ProductAnalysis } from "@/types";

/** Net profit that earns the full profit part of the deal score. */
export const DEAL_FULL_PROFIT = 20;
/** Discount vs. similar listings that earns the full discount part. */
export const DEAL_FULL_DISCOUNT = 0.4;
/** Selling likelihood assumed when it can't be estimated (shown as such). */
const UNKNOWN_SELLING = 40;

export const DEAL_PARTS = { profit: 60, selling: 25, discount: 15 } as const;

export interface DealScore {
  /** 0–100, or null without a resale estimate (no profit can be computed). */
  value: number | null;
  profit: number;
  selling: number;
  discount: number;
  sellingKnown: boolean;
  discountKnown: boolean;
}

export type DealTier = "top" | "good" | "fair" | "weak" | "none";

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * Deal score: one number for "how good is this listing to flip".
 *  - Profit, up to 60 points: estimated net profit, full at €20.
 *  - Selling likelihood, up to 25 points.
 *  - Discount vs. similar listings, up to 15 points, full at 40% below.
 * A listing with €20 net profit, average selling likelihood and a 30% discount scores about 82.
 * No profit (≤ 0) means no profit points; the score then can't exceed 40.
 */
export function dealScore(a: ProductAnalysis): DealScore {
  const net = a.profit.netProfit;
  const sellingKnown = a.scores.sellingLikelihood.value != null;
  const disc = a.discountVsMarket.value;
  if (net == null) return { value: null, profit: 0, selling: 0, discount: 0, sellingKnown, discountKnown: disc != null };
  const profit = DEAL_PARTS.profit * clamp01(net / DEAL_FULL_PROFIT);
  const selling = DEAL_PARTS.selling * clamp01((a.scores.sellingLikelihood.value ?? UNKNOWN_SELLING) / 100);
  const discount = DEAL_PARTS.discount * clamp01((disc ?? 0) / DEAL_FULL_DISCOUNT);
  return {
    value: Math.round(profit + selling + discount),
    profit: Math.round(profit * 10) / 10,
    selling: Math.round(selling * 10) / 10,
    discount: Math.round(discount * 10) / 10,
    sellingKnown,
    discountKnown: disc != null,
  };
}

export function dealTier(value: number | null): DealTier {
  if (value == null) return "none";
  if (value >= 80) return "top";
  if (value >= 60) return "good";
  if (value >= 40) return "fair";
  return "weak";
}

export const DEAL_TIER_LABEL: Record<DealTier, string> = {
  top: "Top deal",
  good: "Good deal",
  fair: "Fair",
  weak: "Weak",
  none: "No estimate",
};
