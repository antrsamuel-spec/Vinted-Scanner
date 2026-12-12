import { describe, expect, it } from "vitest";
import { findTemplates, profileFromFound, type FinderRow } from "./finder";
import { GENERAL_TEMPLATES } from "@/config/profileTemplates";
import { createProfile } from "@/config/defaults";
import { validateNode } from "@/services/rules/evaluate";
import { matchProfile } from "@/services/rules/profiles";
import { HOUR, NOW, analysis, product } from "@/test/factories";

function row(price: number, opp: number, favs: number, discount: number | null, ageH: number): FinderRow {
  const p = product({ price, favourites: favs, listedAt: NOW - ageH * HOUR });
  const a = analysis(p.id, { opp, net: opp >= 50 ? 20 : 5 });
  a.demandSignals.favourites = { value: favs, provenance: "observed" };
  a.discountVsMarket = discount == null ? { value: null, provenance: "unavailable" } : { value: discount, provenance: "derived" };
  a.listingAgeHours = { value: ageH, provenance: "observed" };
  return { product: p, analysis: a };
}

/** 25 cheap, wanted bargains scoring 85, plus 60 ordinary listings scoring 40–60. */
function data(): FinderRow[] {
  const rows: FinderRow[] = [];
  for (let i = 0; i < 25; i++) rows.push(row(12 + (i % 6), 85, 15 + i, 0.45, 10 + i));
  for (let i = 0; i < 60; i++) rows.push(row(15 + (i % 40), 40 + (i % 20), i % 8, 0.05, 30 + i * 3));
  return rows;
}

const opts = { minScore: 80, minCount: 20, minProfit: 10, shippingDefault: 3.5, now: NOW };

describe("score-target template finder", () => {
  it("finds general filters with 20+ listings at 80+, picking them out cleanly", () => {
    const r = findTemplates(data(), opts);
    expect(r.available).toBe(25);
    expect(r.reached).toBe(true);
    expect(r.templates.length).toBeGreaterThan(0);
    for (const t of r.templates) expect(t.hits).toBeGreaterThanOrEqual(20);
    expect(r.templates[0].precision).toBe(1);
  });

  it("reports honestly when the data cannot reach the target", () => {
    const r = findTemplates(data(), { ...opts, minCount: 30 });
    expect(r.available).toBe(25);
    expect(r.reached).toBe(false);
    expect(r.templates[0].hits).toBe(25); // the closest possible
  });

  it("produces profiles that match the same listings", () => {
    const rows = data();
    const [t] = findTemplates(rows, opts).templates;
    const profile = profileFromFound(t, 10);
    expect(validateNode(profile.advanced)).toEqual([]);
    const hits = rows.filter((r) => matchProfile(profile, { product: r.product, analysis: r.analysis, now: NOW }, 3.5) === true && r.analysis.opportunity.value! >= 80);
    expect(hits.length).toBe(t.hits);
  });
});

describe("general templates", () => {
  it("are five valid profiles; 'Top tier only' keeps exactly the 80+ listings", () => {
    expect(GENERAL_TEMPLATES).toHaveLength(5);
    for (const t of GENERAL_TEMPLATES) expect(validateNode(createProfile(t.build()).advanced)).toEqual([]);
    const top = createProfile(GENERAL_TEMPLATES[0].build());
    const rows = data();
    const matched = rows.filter((r) => matchProfile(top, { product: r.product, analysis: r.analysis, now: NOW }, 3.5) === true);
    expect(matched.length).toBe(25);
  });
});
