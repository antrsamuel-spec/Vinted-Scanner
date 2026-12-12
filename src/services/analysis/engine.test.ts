import { describe, expect, it } from "vitest";
import { analyzeAll } from "./engine";
import { sortRows } from "@/services/ranking/sort";
import { DAY, HOUR, NOW, product, settings, snap } from "@/test/factories";

describe("analysis engine (integration)", () => {
  it("produces no resale estimate and a capped score without comparables", () => {
    const lone = product({ category: "Unique things", brand: "Solo", favourites: 200, listedAt: NOW - HOUR });
    const { analyses } = analyzeAll({ products: [lone], snapshotsByProduct: new Map(), saved: [], profiles: [], rules: [], settings: settings(), now: NOW });
    const a = analyses[0];
    expect(a.resale.value).toBeNull();
    expect(a.profit.netProfit).toBeNull();
    expect(a.opportunity.value!).toBeLessThanOrEqual(50);
    expect(a.warnings.length).toBeGreaterThan(0);
  });

  it("ranks a cheap, in-demand listing above an over-priced one in the same market", () => {
    const market = Array.from({ length: 8 }, (_, i) => product({ price: 40 + i, favourites: 8, listedAt: NOW - 3 * DAY }));
    const bargain = product({ id: "bargain", price: 15, favourites: 40, listedAt: NOW - 6 * HOUR });
    const pricey = product({ id: "pricey", price: 60, favourites: 2, listedAt: NOW - 6 * HOUR });
    const products = [...market, bargain, pricey];
    const snaps = new Map([
      ["bargain", [snap("bargain", NOW - 5 * HOUR, 25, 15), snap("bargain", NOW, 40, 15)]],
      ["pricey", [snap("pricey", NOW - 5 * HOUR, 2, 60), snap("pricey", NOW, 2, 60)]],
    ]);
    const { analyses } = analyzeAll({ products, snapshotsByProduct: snaps, saved: [], profiles: [], rules: [], settings: settings(), now: NOW });
    const rows = products.map((p) => ({ product: p, analysis: analyses.find((a) => a.productId === p.id)! }));
    const ranked = sortRows(rows, "opportunity");
    expect(ranked[0].product.id).toBe("bargain");
    const bargainA = rows.find((r) => r.product.id === "bargain")!.analysis;
    expect(bargainA.discountVsMarket.value!).toBeGreaterThan(0.6);
    expect(bargainA.resale.basis).toBe("active-asking");
    expect(bargainA.reasons.some((r) => r.includes("below the median"))).toBe(true);
    expect(rows.find((r) => r.product.id === "pricey")!.analysis.profit.netProfit!).toBeLessThan(0);
  });

  it("uses your recorded sales as verified resale evidence", () => {
    const sold = [product({ id: "s1", price: 10 }), product({ id: "s2", price: 10 })];
    const target = product({ id: "t", price: 12 });
    const { analyses } = analyzeAll({
      products: [...sold, target],
      snapshotsByProduct: new Map(),
      saved: sold.map((s) => ({ productId: s.id, status: "sold" as const, watchlistIds: [], notes: "", savedAt: 0, updatedAt: 0, actualSalePrice: 50 })),
      profiles: [],
      rules: [],
      settings: settings(),
      now: NOW,
    });
    const a = analyses.find((x) => x.productId === "t")!;
    expect(a.resale.basis).toBe("verified-sales");
    expect(a.resale.value).toBe(50);
  });

  it("is deterministic", () => {
    const products = Array.from({ length: 12 }, (_, i) => product({ id: `p${i}`, price: 10 + i * 3, favourites: i * 2, listedAt: NOW - i * HOUR }));
    const run = () =>
      analyzeAll({ products, snapshotsByProduct: new Map(), saved: [], profiles: [], rules: [], settings: settings(), now: NOW }).analyses.map((a) => a.opportunity.value);
    expect(run()).toEqual(run());
  });
});

describe("score scale (evidence calibration)", () => {
  it("lets an excellent, well-evidenced listing reach the top tier", () => {
    const market = Array.from({ length: 20 }, (_, i) =>
      product({ title: `Nike Air Force 1 white ${40 + (i % 5)}`, brand: "Nike", category: "Sneakers", price: 70 + (i % 3) * 5, favourites: 10, listedAt: NOW - 5 * DAY, status: i % 2 ? "sold" : "active", statusReported: true }),
    );
    const t = product({ id: "t", title: "Nike Air Force 1 white 42", brand: "Nike", category: "Sneakers", price: 20, favourites: 40, views: 300, listedAt: NOW - 3 * HOUR, statusReported: true });
    const snaps = new Map([["t", [snap("t", NOW - 3 * HOUR, 5, 20), snap("t", NOW - HOUR, 25, 20), snap("t", NOW, 40, 20)]]]);
    const { analyses } = analyzeAll({ products: [...market, t], snapshotsByProduct: snaps, saved: [], profiles: [], rules: [], settings: settings(), now: NOW });
    const a = analyses.find((x) => x.productId === "t")!;
    expect(a.opportunity.value!).toBeGreaterThanOrEqual(80);
    expect(a.tier).toBe("top");
    // The same listing with the strict (old) calibration stays below 80.
    const strict = analyzeAll({ products: [...market, t], snapshotsByProduct: snaps, saved: [], profiles: [], rules: [], settings: settings((s) => (s.ranking.fullEvidenceAt = 1)), now: NOW });
    expect(strict.analyses.find((x) => x.productId === "t")!.opportunity.value!).toBeLessThan(80);
  });
});
