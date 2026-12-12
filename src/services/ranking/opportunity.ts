import type { OpportunityTier, OpportunityWeights, ProductAnalysis, Score } from "@/types";
import { clamp, round } from "@/utils/stats";
import { aggregate } from "./scores";

export interface OpportunityInput {
  scores: ProductAnalysis["scores"];
  netProfit: number | null;
  minProfit: number;
  weights: OpportunityWeights;
  /** Score that missing evidence is assumed to have (shrinkage target). */
  prior: number;
  /** Confidence at which evidence counts as complete for shrinkage (default 0.75; 1 = no rescaling). */
  fullEvidenceAt?: number;
}

export interface OpportunityResult {
  score: Score;
  caps: string[];
}

/**
 * Overall opportunity score (0–100).
 *
 * 1. Weighted average of the five component scores, each weighted by
 *    (user weight × that score's confidence). Missing scores are skipped, so
 *    their weight is redistributed proportionally to the available ones.
 * 2. Overall confidence C = Σ wᵢ·cᵢ / Σ wᵢ.
 * 3. Shrinkage: value = E·raw + (1 − E)·prior, where E = min(1, C / fullEvidenceAt)
 *    is the evidence weight. With little evidence the score is pulled toward a
 *    modest prior, so a listing with almost no data cannot reach a high score;
 *    evidence at or above `fullEvidenceAt` (default 75%) counts as complete, so
 *    well-evidenced listings can use the whole scale. The reported confidence
 *    stays C.
 * 4. Hard caps (documented and shown to the user):
 *    - no resale estimate            → max 50
 *    - estimated net profit ≤ 0      → max 20
 *    - net profit below your minimum → max 50
 *    - selling likelihood < 25 with confidence ≥ 0.4 → max 55
 */
export function computeOpportunity(i: OpportunityInput): OpportunityResult {
  const w = i.weights;
  const { profitability, sellingLikelihood, demand, competition, freshness } = i.scores;
  const component = (key: string, label: string, weight: number, s: Score) => ({
    key,
    label,
    weight,
    score: s.value,
    detail: s.value == null ? "Unavailable" : `${Math.round(s.value)}/100 · ${Math.round(s.confidence * 100)}% confidence`,
    reliability: s.value == null ? 0 : s.confidence,
  });
  const raw = aggregate([
    component("profitability", "Profitability", w.profitability, profitability),
    component("selling_likelihood", "Selling likelihood", w.sellingLikelihood, sellingLikelihood),
    component("demand", "Demand", w.demand, demand),
    component("competition", "Low competition", w.competition, competition),
    component("freshness", "Freshness", w.freshness, freshness),
  ]);
  const caps: string[] = [];
  if (raw.value == null) return { score: { ...raw, value: null }, caps };

  const full = i.fullEvidenceAt != null && i.fullEvidenceAt > 0 ? Math.min(1, i.fullEvidenceAt) : 1;
  const evidence = Math.min(1, raw.confidence / full);
  let value = evidence * raw.value + (1 - evidence) * i.prior;
  const cap = (max: number, reason: string) => {
    if (value > max) {
      value = max;
      caps.push(reason);
    }
  };
  if (i.netProfit == null) cap(50, "Capped at 50: no resale estimate, so profit cannot be assessed.");
  else if (i.netProfit <= 0) cap(20, "Capped at 20: estimated net profit is not positive.");
  else if (i.netProfit < i.minProfit) cap(50, "Capped at 50: estimated net profit is below your minimum.");
  if (sellingLikelihood.value != null && sellingLikelihood.value < 25 && sellingLikelihood.confidence >= 0.4) {
    cap(55, "Capped at 55: weak selling likelihood.");
  }
  return { score: { ...raw, value: round(clamp(value), 1) }, caps };
}

export function tierOf(score: number | null): OpportunityTier {
  if (score == null) return "poor";
  if (score >= 80) return "top";
  if (score >= 65) return "strong";
  if (score >= 50) return "moderate";
  if (score >= 35) return "weak";
  return "poor";
}

export const TIER_LABEL: Record<OpportunityTier, string> = {
  top: "Top opportunity",
  strong: "Strong",
  moderate: "Moderate",
  weak: "Weak",
  poor: "Poor",
};
