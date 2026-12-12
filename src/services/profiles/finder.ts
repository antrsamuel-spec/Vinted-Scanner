import type { ProductAnalysis, Product, ProfileFilters, RuleCondition, RuleGroup, SearchProfile } from "@/types";
import { createProfile } from "@/config/defaults";
import { matchProfile } from "@/services/rules/profiles";
import { formatMoney } from "@/utils/format";
import { newId } from "@/utils/id";

/**
 * Template finder: searches general (non-brand) filter combinations on your
 * own data for ones where at least `minCount` matching listings score
 * `minScore` or higher, preferring filters that pick those listings out
 * cleanly (high share of matches at the target score).
 *
 * Dimensions: price cap, maximum listing age, minimum favourites, minimum
 * discount vs. similar listings. A filter can only select listings, never
 * raise their scores, so the target is reachable only if your data contains
 * enough listings at that score.
 */

export interface FinderRow {
  product: Product;
  analysis: ProductAnalysis;
}

export interface FinderOptions {
  minScore: number;
  minCount: number;
  minProfit: number;
  shippingDefault: number;
  now?: number;
  count?: number;
}

export interface FoundTemplate {
  name: string;
  filters: ProfileFilters;
  advanced: RuleGroup;
  /** Listings matching the filters. */
  matched: number;
  /** Of those, listings scoring at least the target. */
  hits: number;
  /** hits / matched */
  precision: number;
}

export interface FinderResult {
  /** Listings in your data at or above the target score (the ceiling for any filter). */
  available: number;
  templates: FoundTemplate[];
  /** True when the templates reach the target count. */
  reached: boolean;
}

const PRICE_CAPS = [undefined, 10, 15, 20, 30, 50];
const AGES = [undefined, 24, 72];
const FAVS = [undefined, 5, 10, 20];
const DISCOUNTS = [undefined, 20, 40];

const cond = (metric: string, value: number): RuleCondition => ({ kind: "condition", id: newId("c"), metric, operator: "gte", value });

function describe(price?: number, age?: number, favs?: number, disc?: number): string {
  const parts: string[] = [];
  if (disc != null) parts.push(`${disc}%+ below similar`);
  if (favs != null) parts.push(`${favs}+ favourites`);
  if (age != null) parts.push(age <= 24 ? "listed today" : `≤ ${age / 24} days old`);
  if (price != null) parts.push(`under ${formatMoney(price, { digits: 0 })}`);
  return parts.length ? parts.join(", ").replace(/^./, (c) => c.toUpperCase()) : "Everything";
}

export function findTemplates(rows: FinderRow[], o: FinderOptions): FinderResult {
  const now = o.now ?? Date.now();
  const pool = rows.filter((r) => !r.analysis.excluded);
  const isHit = (r: FinderRow) => (r.analysis.opportunity.value ?? -1) >= o.minScore;
  const available = pool.filter(isHit).length;

  const candidates: (FoundTemplate & { ids: Set<string> })[] = [];
  for (const price of PRICE_CAPS)
    for (const age of AGES)
      for (const favs of FAVS)
        for (const disc of DISCOUNTS) {
          if (price == null && age == null && favs == null && disc == null) continue; // "everything" is not a template
          const filters: ProfileFilters = { ...createProfile().filters, priceMax: price, maxListingAgeHours: age };
          const children: RuleCondition[] = [];
          if (favs != null) children.push(cond("favourites", favs));
          if (disc != null) children.push(cond("discount_vs_market", disc));
          const advanced: RuleGroup = { kind: "group", id: newId("g"), combinator: "AND", children };
          const profile = createProfile({ filters, advanced });
          const matched = pool.filter((r) => matchProfile(profile, { product: r.product, analysis: r.analysis, now }, r.product.shippingPrice ?? o.shippingDefault) === true);
          if (matched.length === 0) continue;
          const hits = matched.filter(isHit);
          candidates.push({
            name: describe(price, age, favs, disc),
            filters,
            advanced,
            matched: matched.length,
            hits: hits.length,
            precision: hits.length / matched.length,
            ids: new Set(matched.map((r) => r.product.id)),
          });
        }

  const reaching = candidates.filter((c) => c.hits >= o.minCount);
  const reached = reaching.length > 0;
  // Reaching the target: cleanest selection first. Otherwise: closest to the target count.
  const ranked = (reached ? reaching : candidates).sort((a, b) =>
    reached
      ? b.precision - a.precision || b.hits - a.hits || a.name.localeCompare(b.name)
      : b.hits - a.hits || b.precision - a.precision || a.name.localeCompare(b.name),
  );

  const chosen: typeof candidates = [];
  for (const c of ranked) {
    if (chosen.length >= (o.count ?? 5)) break;
    const sameListings = chosen.some((x) => {
      if (x.ids.size !== c.ids.size) return false;
      for (const id of c.ids) if (!x.ids.has(id)) return false;
      return true;
    });
    if (!sameListings) chosen.push(c);
  }
  return { available, reached, templates: chosen.map(({ ids: _ids, ...t }) => ({ ...t, precision: Math.round(t.precision * 1000) / 1000 })) };
}

export function profileFromFound(t: FoundTemplate, minProfit: number, colour?: string): SearchProfile {
  return createProfile({
    name: t.name,
    filters: structuredClone(t.filters),
    advanced: structuredClone(t.advanced),
    requirements: { minNetProfit: minProfit },
    sortMode: "opportunity",
    ...(colour ? { colour } : {}),
  });
}
