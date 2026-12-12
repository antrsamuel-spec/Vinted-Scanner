import { describe, expect, it } from "vitest";
import { SimilarTitleIndex, priceCheckQuery, titleSimilarity, titleTokens } from "./similar";
import { estimateResale } from "@/services/profitability/resale";
import { analyzeAll } from "@/services/analysis/engine";
import { NOW, product, settings } from "@/test/factories";

const nike = (title: string, price: number, extra: Parameters<typeof product>[0] = {}) => product({ title, price, brand: "Nike", category: "Search: nike", ...extra });

describe("title matching", () => {
  it("ignores case, punctuation, apostrophes, plurals and filler words", () => {
    expect([...titleTokens("Levi's 501 Jeans - size W32, very good condition!")].sort()).toEqual(["501", "jean", "levi", "w32"]);
    expect(titleSimilarity(titleTokens("Levi's 501 jeans"), titleTokens("LEVIS 501 JEAN"))).toBe(1);
  });

  it("adds the brand so titles without it still match", () => {
    expect(titleSimilarity(titleTokens("501 jeans", "Levi's"), titleTokens("Levi's 501 jeans"))).toBe(1);
  });

  it("scores partial overlap with the Dice coefficient", () => {
    // {nike, air, force, 1, white} vs {nike, air, force, 1, black}: 2·4 / (5+5)
    expect(titleSimilarity(titleTokens("Nike Air Force 1 white"), titleTokens("Nike Air Force 1 black"))).toBeCloseTo(0.8);
    expect(titleSimilarity(titleTokens("Nike Air Force 1"), titleTokens("Adidas Samba"))).toBe(0);
  });
});

describe("similar-title index", () => {
  const target = nike("Nike Air Force 1 white 42", 40, { id: "target" });
  const s1 = nike("Nike Air Force 1 white 43", 60);
  const s2 = nike("Air Force 1 white Nike", 70);
  const s3 = nike("Nike Air Force 1 '07 white 42", 80);
  const unrelated = nike("Nike Dunk Low panda", 20);
  const otherBrand = product({ title: "Air Force 1 white 42", brand: "Fake Co", price: 5 });
  const otherCurrency = nike("Nike Air Force 1 white 42", 500, { currency: "PLN" });
  const repost = nike("Nike Air Force 1 white 42", 1, { duplicateOf: "target" });
  const index = new SimilarTitleIndex([target, s1, s2, s3, unrelated, otherBrand, otherCurrency, repost]);

  it("finds same/similar titles and takes their median price", () => {
    const r = index.find(target, 0.6)!;
    expect(r.top.map((m) => m.id).sort()).toEqual([s1.id, s2.id, s3.id].sort());
    expect(r.count).toBe(3);
    expect(r.median).toBe(70);
  });

  it("never counts the item itself, re-posts, other brands or other currencies", () => {
    const ids = index.find(target, 0.3)!.top.map((m) => m.id);
    expect(ids).not.toContain("target");
    expect(ids).not.toContain(repost.id);
    expect(ids).not.toContain(otherBrand.id);
    expect(ids).not.toContain(otherCurrency.id);
  });

  it("with the default 70% threshold, keeps size variants but not other item types", () => {
    const t = settings().profit.titleSimilarity;
    const rain = product({ title: "Northline rain jacket L", brand: "Northline", id: "rain-l" });
    const idx = new SimilarTitleIndex([rain, product({ title: "Northline rain jacket XL", brand: "Northline", id: "rain-xl" }), product({ title: "Northline bomber jacket L", brand: "Northline", id: "bomber" })]);
    expect(idx.find(rain, t)!.top.map((m) => m.id)).toEqual(["rain-xl"]);
  });

  it("respects the similarity threshold", () => {
    expect(index.find(target, 1)).toBeNull(); // nothing has exactly the same words
    expect(index.find(unrelated, 0.6)).toBeNull();
  });

  it("builds a Vinted search query from brand and title words", () => {
    expect(priceCheckQuery({ title: "Air Force 1 white, size 42 – very good condition", brand: "Nike" })).toBe("Nike Air Force 1 white 42");
    expect(priceCheckQuery({ title: "Levi's 501 jeans", brand: "Levi's" })).toBe("Levi's 501 jeans");
  });
});

describe("resale from similar titles", () => {
  const s = settings().profit;
  const similar = { count: 3, median: 70, avgSimilarity: 0.85, top: [] };

  it("is the median of similar listings plus 10%", () => {
    const r = estimateResale(null, s, undefined, similar);
    expect(r.basis).toBe("similar-titles");
    expect(r.value).toBe(77);
    expect(r.similarMedian).toBe(70);
    expect(r.sampleSize).toBe(3);
  });

  it("uses the configured markup", () => {
    expect(estimateResale(null, { ...s, similarMarkup: 0.25 }, undefined, similar).value).toBe(87.5);
  });

  it("needs at least the minimum number of matches, otherwise falls back and says why", () => {
    const r = estimateResale(null, s, undefined, { ...similar, count: 2 });
    expect(r.basis).toBe("none");
    expect(r.value).toBeNull();
    expect(r.note).toContain("Only 2 listings with a similar title");
  });

  it("is skipped when the category-comparables method is selected, and overridden by your own estimate", () => {
    expect(estimateResale(null, { ...s, resaleMethod: "comparables" }, undefined, similar).basis).toBe("none");
    expect(estimateResale(null, s, 99, similar).basis).toBe("user-override");
  });

  it("drives profit, discount and the explanation in a full analysis", () => {
    const target = nike("Nike Air Force 1 white 42", 40, { id: "target" });
    const products = [target, nike("Nike Air Force 1 white 43", 60), nike("Air Force 1 white Nike", 70), nike("Nike Air Force 1 '07 white 42", 80)];
    const { analyses } = analyzeAll({ products, snapshotsByProduct: new Map(), saved: [], profiles: [], rules: [], settings: settings(), now: NOW });
    const a = analyses.find((x) => x.productId === "target")!;
    expect(a.resale.basis).toBe("similar-titles");
    expect(a.resale.value).toBe(77);
    expect(a.profit.resalePrice).toBe(77);
    expect(a.discountVsMarket.value).toBeCloseTo(1 - 40 / 70);
    expect(a.reasons.some((r) => r.includes("similar title"))).toBe(true);
  });
});
