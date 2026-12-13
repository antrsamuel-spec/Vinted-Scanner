import { describe, expect, it } from "vitest";
import { dealScore, dealTier } from "./deal";
import { analysis } from "@/test/factories";

const withDiscount = (a: ReturnType<typeof analysis>, d: number | null) => ({ ...a, discountVsMarket: { value: d, provenance: d == null ? ("unavailable" as const) : ("derived" as const) } });

describe("dealScore", () => {
  it("has no score without a resale estimate", () => {
    expect(dealScore(analysis("a", { opp: 50, net: null })).value).toBeNull();
  });

  it("puts a €20 profit with average selling likelihood and 30% discount above 80", () => {
    const d = dealScore(withDiscount(analysis("a", { opp: 40, net: 20, sell: 50 }), 0.3));
    expect(d.value).toBe(84);
    expect(dealTier(d.value)).toBe("top");
  });

  it("scales profit up to €20 and caps it", () => {
    const at10 = dealScore(withDiscount(analysis("a", { opp: 0, net: 10, sell: 0 }), 0)).value;
    const at40 = dealScore(withDiscount(analysis("a", { opp: 0, net: 40, sell: 0 }), 0)).value;
    expect(at10).toBe(30);
    expect(at40).toBe(60);
  });

  it("gives no profit points to a loss and assumes 40 when selling likelihood is unknown", () => {
    const d = dealScore(withDiscount(analysis("a", { opp: 0, net: -5 }), null));
    expect(d.profit).toBe(0);
    expect(d.selling).toBe(10);
    expect(d.sellingKnown).toBe(false);
    expect(d.value).toBe(10);
  });
});
