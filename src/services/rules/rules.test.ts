import { describe, expect, it } from "vitest";
import type { CustomRule, RuleCondition, RuleGroup } from "@/types";
import { analyzeProduct, buildContext } from "@/services/analysis/engine";
import { evaluateGroup, validateNode } from "./evaluate";
import { favouritesGained } from "@/services/ranking/signals";
import { createProfile } from "@/config/defaults";
import { matchesFilters } from "./profiles";
import { DAY, HOUR, NOW, product, settings, snap } from "@/test/factories";

const cond = (metric: string, operator: RuleCondition["operator"], value?: RuleCondition["value"], extra: Partial<RuleCondition> = {}): RuleCondition => ({
  kind: "condition",
  id: Math.random().toString(),
  metric,
  operator,
  value,
  ...extra,
});
const group = (combinator: "AND" | "OR", children: RuleGroup["children"], negate = false): RuleGroup => ({ kind: "group", id: "g", combinator, children, negate });

function ctxFor(p = product(), snaps = [snap(p.id, NOW, p.favourites)]) {
  const all = [p, ...Array.from({ length: 5 }, (_, i) => product({ price: 30 + i, favourites: 5 }))];
  const context = buildContext({
    products: all,
    snapshotsByProduct: new Map([[p.id, snaps]]),
    saved: [],
    profiles: [],
    rules: [],
    settings: settings(),
    now: NOW,
  });
  return { product: p, analysis: analyzeProduct(p, snaps, context), now: NOW };
}

describe("favourite growth verification", () => {
  it("cannot verify 24h growth from a single snapshot", () => {
    const p = product({ favourites: 20, listedAt: NOW - 3 * DAY });
    expect(favouritesGained(p, [snap(p.id, NOW, 20)], 24).value).toBeNull();
  });
  it("treats all favourites as gained when the listing is younger than the window", () => {
    const p = product({ favourites: 20, listedAt: NOW - 10 * HOUR });
    const m = favouritesGained(p, [snap(p.id, NOW, 20)], 24);
    expect(m.value).toBe(20);
    expect(m.provenance).toBe("derived");
  });
  it("measures growth between two observations ~24h apart", () => {
    const p = product({ favourites: 30, listedAt: NOW - 5 * DAY });
    const m = favouritesGained(p, [snap(p.id, NOW - 23 * HOUR, 12), snap(p.id, NOW, 30)], 24);
    expect(m.value).toBe(18);
  });
  it("rejects a baseline far outside the window", () => {
    const p = product({ favourites: 30, listedAt: NOW - 9 * DAY });
    expect(favouritesGained(p, [snap(p.id, NOW - 4 * DAY, 2), snap(p.id, NOW, 30)], 24).value).toBeNull();
  });
});

describe("rule evaluation", () => {
  const c = ctxFor(product({ price: 15, favourites: 25, title: "Vintage denim jacket", listedAt: NOW - 5 * HOUR }));

  it("evaluates numeric comparisons", () => {
    expect(evaluateGroup(group("AND", [cond("favourites", "gt", 20)]), c).result).toBe(true);
    expect(evaluateGroup(group("AND", [cond("price", "lt", 10)]), c).result).toBe(false);
    expect(evaluateGroup(group("AND", [cond("price", "between", 10, { value2: 20 })]), c).result).toBe(true);
    expect(evaluateGroup(group("AND", [cond("listing_age_hours", "lt", 24)]), c).result).toBe(true);
  });

  it("supports AND / OR / NOT and nesting", () => {
    const nested = group("AND", [cond("favourites", "gt", 20), group("OR", [cond("price", "lt", 10), cond("keywords", "contains", ["denim"])])]);
    expect(evaluateGroup(nested, c).result).toBe(true);
    expect(evaluateGroup({ ...nested, negate: true }, c).result).toBe(false);
    expect(evaluateGroup(group("AND", [cond("keywords", "contains", ["leather"], { negate: true })]), c).result).toBe(true);
  });

  it("returns unknown (not false, not zero) when a metric is unavailable", () => {
    const r = evaluateGroup(group("AND", [cond("views", "gt", 100)]), c);
    expect(r.result).toBe("unknown");
    expect(r.missingMetrics).toContain("views");
  });

  it("uses Kleene logic: OR with a true branch is true despite unknowns; AND with a false branch is false", () => {
    expect(evaluateGroup(group("OR", [cond("views", "gt", 100), cond("favourites", "gt", 20)]), c).result).toBe(true);
    expect(evaluateGroup(group("AND", [cond("views", "gt", 100), cond("favourites", "gt", 99)]), c).result).toBe(false);
  });

  it("supports availability checks", () => {
    expect(evaluateGroup(group("AND", [cond("views", "is_unavailable")]), c).result).toBe(true);
    expect(evaluateGroup(group("AND", [cond("favourites", "is_available")]), c).result).toBe(true);
  });

  it("compares percent metrics in whole percent", () => {
    const p = product({ price: 10, brand: "Zed", category: "Coats" });
    const peers = Array.from({ length: 5 }, () => product({ price: 20, brand: "Zed", category: "Coats" }));
    const context = buildContext({ products: [p, ...peers], snapshotsByProduct: new Map(), saved: [], profiles: [], rules: [], settings: settings(), now: NOW });
    const ctx = { product: p, analysis: analyzeProduct(p, [], context), now: NOW };
    expect(evaluateGroup(group("AND", [cond("discount_vs_market", "gte", 50)]), ctx).result).toBe(true);
    expect(evaluateGroup(group("AND", [cond("discount_vs_market", "gt", 50)]), ctx).result).toBe(false);
  });

  it("validates incomplete conditions", () => {
    expect(validateNode(group("AND", [cond("price", "lt", undefined)]))).toHaveLength(1);
    expect(validateNode(group("AND", [cond("brand", "in", [])]))).toHaveLength(1);
    expect(validateNode(group("AND", [cond("price", "lt", 5)]))).toHaveLength(0);
  });

  it("applies rule actions during analysis", () => {
    const rule: CustomRule = {
      id: "r1",
      name: "Hot",
      description: "",
      enabled: true,
      root: group("AND", [cond("favourites", "gt", 20), cond("price", "lt", 30)]),
      actions: { markHighPriority: true, addToOpportunities: true, notify: true },
      createdAt: NOW,
      updatedAt: NOW,
    };
    const p = product({ price: 15, favourites: 25 });
    const context = buildContext({ products: [p], snapshotsByProduct: new Map(), saved: [], profiles: [], rules: [rule], settings: settings(), now: NOW });
    const a = analyzeProduct(p, [], context);
    expect(a.matchedRuleIds).toEqual(["r1"]);
    expect(a.highPriority).toBe(true);
    expect(a.flagged).toBe(true);
  });
});

describe("profile filters", () => {
  it("matches brand, price range, keywords and exclusions", () => {
    const profile = createProfile({ filters: { ...createProfile().filters, brands: ["levi's"], priceMax: 25, keywords: ["501"], excludeKeywords: ["damaged"] } });
    expect(matchesFilters(profile, product({ brand: "Levi's", price: 20, title: "Levi's 501 jeans" }), 3, NOW)).toBe(true);
    expect(matchesFilters(profile, product({ brand: "Levi's", price: 30, title: "Levi's 501 jeans" }), 3, NOW)).toBe(false);
    expect(matchesFilters(profile, product({ brand: "Levi's", price: 20, title: "Levi's 501 damaged" }), 3, NOW)).toBe(false);
    expect(matchesFilters(profile, product({ brand: undefined, price: 20, title: "501 jeans" }), 3, NOW)).toBe(false);
  });
  it("requires a listing date for a max listing age filter", () => {
    const profile = createProfile({ filters: { ...createProfile().filters, maxListingAgeHours: 24 } });
    expect(matchesFilters(profile, product({ listedAt: undefined }), 3, NOW)).toBe(false);
    expect(matchesFilters(profile, product({ listedAt: NOW - 2 * HOUR }), 3, NOW)).toBe(true);
  });
});
