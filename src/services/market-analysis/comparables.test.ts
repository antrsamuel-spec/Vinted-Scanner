import { describe, expect, it } from "vitest";
import { MarketIndex } from "./comparables";
import { DAY, NOW, product } from "@/test/factories";

const opts = { minComparables: 3, horizonDays: 14, now: NOW };

describe("comparable market", () => {
  it("excludes the product itself and uses the most specific sufficient group", () => {
    const target = product({ id: "t", price: 10 });
    const peers = [20, 30, 40].map((price, i) => product({ id: `p${i}`, price }));
    const stats = new MarketIndex([target, ...peers]).statsFor(target, opts)!;
    expect(stats.level).toBe(0);
    expect(stats.activeCount).toBe(3);
    expect(stats.median).toBe(30);
  });

  it("returns null with fewer than the minimum comparables", () => {
    const target = product({ id: "t" });
    expect(new MarketIndex([target, product(), product()]).statsFor(target, opts)).toBeNull();
  });

  it("computes sell-through only over listings whose horizon has fully elapsed (no survivorship bias)", () => {
    const old = NOW - 30 * DAY;
    const members = [
      // Sold within 14 days: counts as sold.
      product({ id: "s1", status: "sold", listedAt: old, statusChangedAt: old + 5 * DAY, lastSeenAt: old + 5 * DAY }),
      // Observed unsold beyond the horizon: counts as not sold.
      product({ id: "u1", listedAt: old, lastSeenAt: NOW }),
      product({ id: "u2", listedAt: old, lastSeenAt: NOW }),
      // Sold quickly but listed too recently: horizon not elapsed, excluded.
      product({ id: "s2", status: "sold", listedAt: NOW - 3 * DAY, statusChangedAt: NOW - 2 * DAY }),
      product({ id: "s3", status: "sold", listedAt: NOW - 3 * DAY, statusChangedAt: NOW - 2 * DAY }),
    ];
    const target = product({ id: "t" });
    const stats = new MarketIndex([target, ...members]).statsFor(target, opts)!;
    expect(stats.sellThroughSample).toBe(3);
    expect(stats.sellThrough).toBeCloseTo(1 / 3, 6);
  });

  it("ignores listings without a reported status for sell-through", () => {
    const old = NOW - 30 * DAY;
    const members = Array.from({ length: 4 }, (_, i) => product({ id: `x${i}`, statusReported: false, listedAt: old }));
    const target = product({ id: "t" });
    expect(new MarketIndex([target, ...members]).statsFor(target, opts)!.sellThrough).toBeNull();
  });
});
