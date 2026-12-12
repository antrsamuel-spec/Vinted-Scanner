import { describe, expect, it } from "vitest";
import type { Score } from "@/types";
import { computeOpportunity } from "./opportunity";
import { aggregate, freshnessScore, profitabilityScore } from "./scores";
import { compareRows, passesRankFilters, sortRows, type RankedRow } from "./sort";
import { calculateProfit } from "@/services/profitability/profit";
import { analysis, product, score, settings } from "@/test/factories";

const W = settings().ranking.weights;
const PROFIT = settings().profit;

function opp(scores: Partial<Record<"profitability" | "sellingLikelihood" | "demand" | "competition" | "freshness", Score>>, net: number | null) {
  return computeOpportunity({
    scores: {
      profitability: scores.profitability ?? score(null, 0),
      sellingLikelihood: scores.sellingLikelihood ?? score(null, 0),
      demand: scores.demand ?? score(null, 0),
      competition: scores.competition ?? score(null, 0),
      freshness: scores.freshness ?? score(null, 0),
    },
    netProfit: net,
    minProfit: PROFIT.minProfit,
    weights: W,
    prior: 25,
    fullEvidenceAt: settings().ranking.fullEvidenceAt,
  });
}

describe("aggregate", () => {
  it("redistributes weight away from missing components and lowers confidence", () => {
    const s = aggregate([
      { key: "a", label: "a", weight: 50, score: 80, detail: "", reliability: 1 },
      { key: "b", label: "b", weight: 50, score: null, detail: "", reliability: 0 },
    ]);
    expect(s.value).toBe(80);
    expect(s.confidence).toBe(0.5);
  });
  it("is null with no evidence at all", () => {
    expect(aggregate([{ key: "a", label: "a", weight: 1, score: null, detail: "", reliability: 0 }]).value).toBeNull();
  });
});

describe("opportunity score", () => {
  it("ranks a liquid €25 flip above an illiquid €40 flip (brief example A vs B)", () => {
    // Product A: buy €15, resell €60, net ≈ €40, selling likelihood 35, weak demand.
    const profitA = calculateProfit({ price: 15, shippingPrice: 0, resalePrice: 60 }, PROFIT);
    // Product B: buy €25, resell €55, net ≈ €25, selling likelihood 90, strong demand.
    const profitB = calculateProfit({ price: 25, shippingPrice: 0, resalePrice: 55 }, PROFIT);
    const resale = { value: 0, basis: "observed-sales" as const, level: 0, levelLabel: "", sampleSize: 10, confidence: 0.9, note: "" };
    const a = opp(
      { profitability: profitabilityScore(profitA, resale, PROFIT), sellingLikelihood: score(35, 0.9), demand: score(25, 0.9), competition: score(50, 0.8), freshness: score(60) },
      profitA.netProfit,
    );
    const b = opp(
      { profitability: profitabilityScore(profitB, resale, PROFIT), sellingLikelihood: score(90, 0.9), demand: score(85, 0.9), competition: score(50, 0.8), freshness: score(60) },
      profitB.netProfit,
    );
    expect(profitA.netProfit!).toBeGreaterThan(profitB.netProfit!);
    expect(b.score.value!).toBeGreaterThan(a.score.value!);
  });

  it("does not let very high profit with near-zero demand rank first", () => {
    const highProfitNoDemand = opp({ profitability: score(100), sellingLikelihood: score(10), demand: score(5), competition: score(60), freshness: score(80) }, 80);
    const balanced = opp({ profitability: score(65), sellingLikelihood: score(75), demand: score(70), competition: score(55), freshness: score(60) }, 18);
    expect(balanced.score.value!).toBeGreaterThan(highProfitNoDemand.score.value!);
    expect(highProfitNoDemand.score.value!).toBeLessThanOrEqual(55);
  });

  it("caps a high-profit listing with weak selling likelihood even when other scores are strong", () => {
    const r = opp({ profitability: score(100), sellingLikelihood: score(15), demand: score(90), competition: score(90), freshness: score(90) }, 80);
    expect(r.score.value).toBe(55);
    expect(r.caps.some((c) => c.includes("weak selling likelihood"))).toBe(true);
  });

  it("prevents a product with almost no information from scoring high", () => {
    // Only freshness is known (100) at weak reliability; no resale estimate.
    const r = opp({ freshness: score(100, 0.4) }, null);
    expect(r.score.value!).toBeLessThan(35);
    expect(r.score.confidence).toBeLessThan(0.1);
  });

  it("caps opportunities without a resale estimate at 50", () => {
    const r = opp({ sellingLikelihood: score(100), demand: score(100), competition: score(100), freshness: score(100) }, null);
    expect(r.score.value).toBe(50);
    expect(r.caps.length).toBe(1);
  });

  it("caps unprofitable listings at 20", () => {
    const r = opp({ profitability: score(0), sellingLikelihood: score(95), demand: score(95), competition: score(95), freshness: score(95) }, -3);
    expect(r.score.value).toBeLessThanOrEqual(20);
  });

  it("responds to weight changes", () => {
    const scores = { profitability: score(90), sellingLikelihood: score(40), demand: score(40), competition: score(40), freshness: score(40) };
    const base = computeOpportunity({ scores, netProfit: 30, minProfit: 10, weights: W, prior: 25 }).score.value!;
    const profitHeavy = computeOpportunity({ scores, netProfit: 30, minProfit: 10, weights: { ...W, profitability: 90 }, prior: 25 }).score.value!;
    expect(profitHeavy).toBeGreaterThan(base);
  });
});

describe("freshness", () => {
  it("halves at the half-life and is low-confidence without a listing date", () => {
    expect(freshnessScore({ value: 48, provenance: "observed" }, 0, 48).value).toBe(50);
    const unknown = freshnessScore({ value: null, provenance: "unavailable" }, 1, 48);
    expect(unknown.confidence).toBe(0.4);
  });
});

describe("sorting", () => {
  const row = (id: string, o: Parameters<typeof analysis>[1], listedAt?: number): RankedRow => ({
    product: product({ id, listedAt }),
    analysis: analysis(id, o),
  });

  it("sorts by opportunity descending", () => {
    const rows = [row("a", { opp: 40 }), row("b", { opp: 88 }), row("c", { opp: 65 })];
    expect(sortRows(rows, "opportunity").map((r) => r.product.id)).toEqual(["b", "c", "a"]);
  });

  it("applies tie-breakers in order: net profit, selling likelihood, demand, confidence, newest", () => {
    const rows = [
      row("lowNet", { opp: 70, net: 10, sell: 99 }),
      row("highNet", { opp: 70, net: 20, sell: 10 }),
      row("sameNetLowSell", { opp: 70, net: 20, sell: 5 }),
    ];
    expect(sortRows(rows, "opportunity").map((r) => r.product.id)).toEqual(["highNet", "sameNetLowSell", "lowNet"]);

    const demandTie = [row("d1", { opp: 60, net: 5, sell: 50, demand: 30 }), row("d2", { opp: 60, net: 5, sell: 50, demand: 70 })];
    expect(sortRows(demandTie, "opportunity")[0].product.id).toBe("d2");

    const confTie = [row("c1", { opp: 60, net: 5, sell: 50, demand: 50, conf: 0.4 }), row("c2", { opp: 60, net: 5, sell: 50, demand: 50, conf: 0.9 })];
    expect(sortRows(confTie, "opportunity")[0].product.id).toBe("c2");

    const newestTie = [row("old", { opp: 60, net: 5, sell: 50, demand: 50 }, 1000), row("new", { opp: 60, net: 5, sell: 50, demand: 50 }, 5000)];
    expect(sortRows(newestTie, "opportunity")[0].product.id).toBe("new");
  });

  it("puts unavailable values last and is deterministic", () => {
    const rows = [row("z", { opp: null }), row("y", { opp: 10 }), row("x", { opp: null })];
    const sorted = sortRows(rows, "opportunity").map((r) => r.product.id);
    expect(sorted).toEqual(["y", "x", "z"]);
    expect(sortRows([...rows].reverse(), "opportunity").map((r) => r.product.id)).toEqual(sorted);
  });

  it("re-sorts when scores change", () => {
    const a = row("a", { opp: 50 });
    const b = row("b", { opp: 60 });
    expect(sortRows([a, b], "opportunity")[0].product.id).toBe("b");
    a.analysis = analysis("a", { opp: 75 });
    expect(sortRows([a, b], "opportunity")[0].product.id).toBe("a");
  });

  it("supports alternative modes", () => {
    const rows = [row("a", { opp: 90, net: 5 }), row("b", { opp: 40, net: 30 })];
    expect(sortRows(rows, "net_profit")[0].product.id).toBe("b");
    expect([...rows].sort(compareRows("opportunity"))[0].product.id).toBe("a");
  });

  it("filters out rows whose metric is unavailable when a minimum is set", () => {
    expect(passesRankFilters(row("a", { opp: 70, net: null }), { minNetProfit: 5 })).toBe(false);
    expect(passesRankFilters(row("a", { opp: 70, net: 8 }), { minNetProfit: 5, minOpportunity: 60 })).toBe(true);
    expect(passesRankFilters(row("a", { opp: 50 }), { minOpportunity: 60 })).toBe(false);
  });
});

describe("evidence calibration", () => {
  const strong = { profitability: score(98, 0.75), sellingLikelihood: score(80, 0.7), demand: score(85, 0.9), competition: score(75, 0.9), freshness: score(96, 1) };

  it("lets a well-evidenced, excellent listing reach the top tier (80+)", () => {
    expect(opp(strong, 50).score.value!).toBeGreaterThanOrEqual(80);
  });

  it("still pulls thinly evidenced listings toward the prior", () => {
    const thin = opp({ profitability: score(98, 0.3), demand: score(95, 0.2) }, 50).score;
    expect(thin.confidence).toBeLessThan(0.4);
    expect(thin.value!).toBeLessThan(65);
  });

  it("keeps reporting the real confidence", () => {
    const r = opp(strong, 50).score;
    expect(r.confidence).toBeLessThan(1);
  });

  it("with full evidence at 100% behaves like the strict model", () => {
    const strict = computeOpportunity({ scores: { ...strong }, netProfit: 50, minProfit: PROFIT.minProfit, weights: W, prior: 25, fullEvidenceAt: 1 }).score.value!;
    expect(strict).toBeLessThan(opp(strong, 50).score.value!);
  });
});
