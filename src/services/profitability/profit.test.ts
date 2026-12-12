import { describe, expect, it } from "vitest";
import { calculateProfit, realizedProfit } from "./profit";
import { settings } from "@/test/factories";

describe("calculateProfit", () => {
  const s = settings((x) => {
    x.profit = { ...x.profit, buyerFeeFixed: 0.7, buyerFeePct: 0.05, inboundShipping: 4, sellingFeePct: 0.1, sellingFeeFixed: 0.5, outboundShipping: 0, packaging: 1, repair: 2, other: 0.5 };
  }).profit;

  it("computes every cost line, profit, margin and ROI", () => {
    const r = calculateProfit({ price: 20, resalePrice: 60 }, s);
    expect(r.buyerFees).toBe(1.7); // 0.70 + 5% of 20
    expect(r.purchaseCost).toBe(25.7); // 20 + 1.70 + 4
    expect(r.totalCost).toBe(29.2); // + packaging 1 + repair 2 + other 0.5
    expect(r.sellingFees).toBe(6.5); // 10% of 60 + 0.50
    expect(r.grossProfit).toBe(34.3); // 60 − 25.70
    expect(r.netProfit).toBe(24.3); // 60 − 29.20 − 6.50
    expect(r.margin).toBeCloseTo(24.3 / 60, 6);
    expect(r.roi).toBeCloseTo(24.3 / 29.2, 6);
  });

  it("uses listing shipping when stated instead of the default", () => {
    const r = calculateProfit({ price: 20, shippingPrice: 2.5, resalePrice: 60 }, s);
    expect(r.inboundShipping).toBe(2.5);
    expect(r.purchaseCost).toBe(24.2);
  });

  it("reports negative profit honestly", () => {
    const r = calculateProfit({ price: 50, resalePrice: 40 }, s);
    expect(r.netProfit).toBeLessThan(0);
    expect(r.margin).toBeLessThan(0);
    expect(r.roi).toBeLessThan(0);
  });

  it("returns null profit metrics (not zero) without a resale estimate", () => {
    const r = calculateProfit({ price: 20, resalePrice: null }, s);
    expect(r.netProfit).toBeNull();
    expect(r.grossProfit).toBeNull();
    expect(r.margin).toBeNull();
    expect(r.roi).toBeNull();
    expect(r.purchaseCost).toBe(25.7);
  });
});

describe("realizedProfit", () => {
  it("subtracts purchase, extra costs and fees", () => {
    expect(realizedProfit({ actualPurchasePrice: 15, actualSalePrice: 45, actualExtraCosts: 3, actualSaleFees: 2 })).toBe(25);
  });
  it("is null until both prices are recorded", () => {
    expect(realizedProfit({ actualPurchasePrice: 15 })).toBeNull();
  });
});
