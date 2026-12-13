import { describe, expect, it } from "vitest";
import { DEFAULT_DEAL_FILTERS, applyDealFilters, searchLabel, sortDeals, type DealFilters } from "./dealFilters";
import { analysis, product } from "@/test/factories";

function row(title: string, net: number | null, extra: { fav24?: number; age?: number; disc?: number; category?: string; sell?: number } = {}) {
  const p = product({ title, category: extra.category ?? "Search: levis 501" });
  const a = analysis(p.id, { opp: 30, net, sell: extra.sell ?? 50 });
  a.excluded = false;
  if (extra.fav24 != null) a.demandSignals.favouritesGained24h = { value: extra.fav24, provenance: "derived" };
  if (extra.age != null) a.listingAgeHours = { value: extra.age, provenance: "observed" };
  if (extra.disc != null) a.discountVsMarket = { value: extra.disc, provenance: "derived" };
  return { product: p, analysis: a };
}

const f = (patch: Partial<DealFilters> = {}): DealFilters => ({ ...DEFAULT_DEAL_FILTERS, ...patch });
const titles = (rows: { product: { title: string } }[]) => rows.map((r) => r.product.title);

describe("applyDealFilters", () => {
  const rows = [
    row("Levis 501 W32", 15, { fav24: 6, age: 10, disc: 0.45 }),
    row("Levis 501 with hole", 18),
    row("Levis 501 replica", 25),
    row("Levis 501 W30", 4, { age: 200 }),
    row("Levis 501 no estimate", null),
    row("Carhartt jacket", 12, { category: "Search: carhartt" }),
  ];

  it("hides damaged, replica and unestimated listings by default", () => {
    expect(titles(applyDealFilters(rows, f()))).toEqual(["Levis 501 W32", "Levis 501 W30", "Carhartt jacket"]);
  });

  it("filters on profit range, discount, favourite growth and age; unknown values never pass", () => {
    expect(titles(applyDealFilters(rows, f({ minProfit: 10, maxProfit: 20 })))).toEqual(["Levis 501 W32", "Carhartt jacket"]);
    expect(titles(applyDealFilters(rows, f({ minDiscount: 40 })))).toEqual(["Levis 501 W32"]);
    expect(titles(applyDealFilters(rows, f({ minFavGain24h: 5 })))).toEqual(["Levis 501 W32"]);
    expect(titles(applyDealFilters(rows, f({ maxAgeHours: 48 })))).toEqual(["Levis 501 W32"]);
  });

  it("scopes to one captured search and excludes extra words", () => {
    expect(titles(applyDealFilters(rows, f({ scope: searchLabel("  Carhartt ") })))).toEqual(["Carhartt jacket"]);
    expect(titles(applyDealFilters(rows, f({ excludeWords: "w30, jacket" })))).toEqual(["Levis 501 W32"]);
  });

  it("sorts by deal score, unknown last", () => {
    const out = sortDeals(applyDealFilters(rows, f({ hideDamaged: false, hideReplicas: false, onlyWithEstimate: false })), "deal");
    expect(out[0].product.title).toBe("Levis 501 replica");
    expect(out[out.length - 1].product.title).toBe("Levis 501 no estimate");
  });
});
