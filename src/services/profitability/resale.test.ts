import { describe, expect, it } from "vitest";
import { estimateResale } from "./resale";
import { settings } from "@/test/factories";
import type { MarketStats } from "@/types";

const market = (level: number): MarketStats => ({
  groupKey: "g",
  level,
  levelLabel: "Levi's · Search: levis 501",
  activeCount: 20,
  sellerCount: 18,
  mean: 30,
  median: 30,
  p25: 22,
  p75: 38,
  min: 8,
  max: 70,
  medianFavourites: 4,
  totalFavourites: 90,
  soldCount: 0,
  soldMedian: null,
  sellThrough: null,
  sellThroughSample: 0,
  verifiedSaleCount: 0,
  verifiedSaleMedian: null,
  comparableIds: [],
});

describe("estimateResale fallback without enough similar titles", () => {
  const s = settings().profit;

  it("applies median + markup to a same-brand group (same search or category)", () => {
    const r = estimateResale(market(1), s, undefined, { count: 1, median: 25, avgSimilarity: 0.8, top: [] });
    expect(r.basis).toBe("active-asking");
    expect(r.value).toBe(33);
    expect(r.note).toContain("same-brand listings");
  });

  it("keeps the conservative asking-to-sale ratio for broad groups", () => {
    const r = estimateResale(market(3), s, undefined, null);
    expect(r.value).toBe(27);
  });

  it("keeps the ratio when the method is category comparables", () => {
    const r = estimateResale(market(1), { ...s, resaleMethod: "comparables" }, undefined, null);
    expect(r.value).toBe(27);
  });
});
