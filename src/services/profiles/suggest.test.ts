import { describe, expect, it } from "vitest";
import { suggestProfiles, profileFromSuggestion, type SuggestionRow } from "./suggest";
import { PROFILE_TEMPLATES } from "@/config/profileTemplates";
import { validateNode } from "@/services/rules/evaluate";
import { createProfile } from "@/config/defaults";
import { NOW, product } from "@/test/factories";

function row(title: string, brand: string, price: number, score: number, net = 10): SuggestionRow {
  return {
    product: product({ title, brand, price }),
    analysis: { excluded: false, opportunity: { value: score, confidence: 0.8 } as SuggestionRow["analysis"]["opportunity"], profit: { netProfit: net } as SuggestionRow["analysis"]["profit"] },
  };
}

/** A market where Nike Air Force listings score well (especially cheap ones) and everything else is average. */
function market(): SuggestionRow[] {
  const rows: SuggestionRow[] = [];
  for (let i = 0; i < 10; i++) rows.push(row(`Nike Air Force 1 white ${40 + i}`, "Nike", 20 + i, 80 - i));
  for (let i = 0; i < 6; i++) rows.push(row(`Nike Air Force 1 black ${40 + i}`, "Nike", 70 + i, 35));
  for (let i = 0; i < 12; i++) rows.push(row(`Zara blazer ${i}`, "Zara", 15 + i, 40));
  for (let i = 0; i < 12; i++) rows.push(row(`Levi's 501 jeans W${28 + i}`, "Levi's", 25, 62, 12));
  for (let i = 0; i < 3; i++) rows.push(row(`Rare grail ${i}`, "Grail", 30, 99)); // too few listings to trust
  return rows;
}

describe("profile suggestions from data", () => {
  it("ranks the filters whose listings score best, with sensible price caps", () => {
    const s = suggestProfiles(market(), { minProfit: 10, now: NOW });
    expect(s.length).toBeGreaterThan(0);
    expect(s[0].filters.brands).toEqual(["Nike"]);
    expect(s[0].filters.keywords.join(" ")).toMatch(/air|force|white/);
    // The expensive, weak black pairs are cut off by a price cap.
    expect(s[0].filters.priceMax).toBeDefined();
    expect(s[0].filters.priceMax!).toBeLessThan(70);
    expect(s[0].stats.avgScore).toBeGreaterThan(70);
  });

  it("does not suggest filters backed by only a few listings, or below-average ones", () => {
    const s = suggestProfiles(market(), { minProfit: 10, now: NOW });
    expect(s.some((x) => x.filters.brands.includes("Grail"))).toBe(false);
    expect(s.some((x) => x.filters.brands.includes("Zara"))).toBe(false);
  });

  it("returns distinct suggestions (no heavy overlap, at most two per brand)", () => {
    const s = suggestProfiles(market(), { minProfit: 10, now: NOW });
    const nike = s.filter((x) => x.filters.brands.includes("Nike"));
    expect(nike.length).toBeLessThanOrEqual(2);
    expect(new Set(s.map((x) => x.name)).size).toBe(s.length);
    expect(s.some((x) => x.filters.brands.includes("Levi's"))).toBe(true);
  });

  it("returns nothing when there is too little data", () => {
    expect(suggestProfiles(market().slice(0, 4), { minProfit: 10, now: NOW })).toEqual([]);
  });

  it("is deterministic", () => {
    const rows = market();
    expect(suggestProfiles(rows, { minProfit: 10, now: NOW })).toEqual(suggestProfiles(rows, { minProfit: 10, now: NOW }));
  });

  it("turns a suggestion into a profile with your minimum profit", () => {
    const [s] = suggestProfiles(market(), { minProfit: 12, now: NOW });
    const p = profileFromSuggestion(s, 12);
    expect(p.name).toBe(s.name);
    expect(p.filters.brands).toEqual(s.filters.brands);
    expect(p.requirements.minNetProfit).toBe(12);
  });
});

describe("starter templates", () => {
  it("are five valid, complete profiles", () => {
    expect(PROFILE_TEMPLATES).toHaveLength(5);
    for (const t of PROFILE_TEMPLATES) {
      const p = createProfile({ name: t.name, ...t.build(10) });
      expect(validateNode(p.advanced)).toEqual([]);
      expect(p.filters.keywords).toBeDefined();
    }
  });
});
