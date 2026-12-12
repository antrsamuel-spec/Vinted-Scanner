import type { Product, ProductAnalysis, SearchProfile, Tri } from "@/types";
import { containsPhrase, equalsLoose } from "@/utils/text";
import { evaluateGroup } from "./evaluate";
import type { MetricContext } from "./metrics";

const anyEq = (list: string[], v: string | undefined) => list.length === 0 || (v != null && list.some((x) => equalsLoose(x, v)));

/**
 * Basic marketplace filters. A filter that is set requires the field to be
 * present: a product without a brand does not match a brand filter.
 */
export function matchesFilters(profile: SearchProfile, p: Product, effectiveShipping: number, now: number): boolean {
  const f = profile.filters;
  const haystack = [p.title, p.description, p.brand].filter(Boolean).join(" ");
  if (f.keywords.length > 0 && !f.keywords.some((k) => containsPhrase(haystack, k))) return false;
  if (f.excludeKeywords.some((k) => containsPhrase(haystack, k))) return false;
  if (!anyEq(f.brands, p.brand)) return false;
  if (!anyEq(f.categories, p.category)) return false;
  if (!anyEq(f.subcategories, p.subcategory)) return false;
  if (!anyEq(f.sizes, p.size)) return false;
  if (!anyEq(f.colours, p.colour)) return false;
  if (!anyEq(f.materials, p.material)) return false;
  if (!anyEq(f.genders, p.gender)) return false;
  if (f.locations.length > 0 && !f.locations.some((l) => containsPhrase([p.location, p.country].filter(Boolean).join(" "), l))) return false;
  if (f.conditions.length > 0 && !f.conditions.includes(p.condition)) return false;
  if (f.priceMin != null && p.price < f.priceMin) return false;
  if (f.priceMax != null && p.price > f.priceMax) return false;
  if (f.maxShipping != null && effectiveShipping > f.maxShipping) return false;
  if (f.maxListingAgeHours != null) {
    if (p.listedAt == null) return false;
    if ((now - p.listedAt) / 3_600_000 > f.maxListingAgeHours) return false;
  }
  return true;
}

export function meetsRequirements(profile: SearchProfile, a: Pick<ProductAnalysis, "profit" | "scores" | "opportunity">): boolean {
  const r = profile.requirements;
  const ok = (v: number | null, min?: number) => min == null || (v != null && v >= min);
  return (
    ok(a.profit.netProfit, r.minNetProfit) &&
    ok(a.profit.margin, r.minMargin) &&
    ok(a.profit.roi, r.minRoi) &&
    ok(a.scores.sellingLikelihood.value, r.minSellingLikelihood) &&
    ok(a.opportunity.value, r.minOpportunity)
  );
}

export function matchProfile(profile: SearchProfile, ctx: MetricContext, effectiveShipping: number): Tri {
  if (!matchesFilters(profile, ctx.product, effectiveShipping, ctx.now)) return false;
  if (!meetsRequirements(profile, ctx.analysis)) return false;
  return evaluateGroup(profile.advanced, ctx).result;
}
