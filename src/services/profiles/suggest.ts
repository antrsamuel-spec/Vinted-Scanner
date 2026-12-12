import type { Product, ProductAnalysis, ProfileFilters, SearchProfile } from "@/types";
import { createProfile } from "@/config/defaults";
import { matchesFilters } from "@/services/rules/profiles";
import { STOPWORDS } from "@/services/market-analysis/similar";
import { normalizeKey, titleCase } from "@/utils/text";
import { mean, quantile, round } from "@/utils/stats";
import { formatMoney } from "@/utils/format";

/**
 * "Best profiles from your data": searches simple filter combinations (brand,
 * brand + title phrase, title phrase, each with optional price caps) and keeps
 * the ones whose matching listings have the highest opportunity scores.
 *
 * A candidate's quality is its mean opportunity score shrunk toward the overall
 * mean (k pseudo-listings), so a filter matching three lucky listings cannot
 * beat one with a long, consistent record. Near-duplicate suggestions (heavily
 * overlapping listings) are skipped so the five are genuinely different.
 */

export interface SuggestionRow {
  product: Product;
  analysis: Pick<ProductAnalysis, "opportunity" | "profit" | "excluded">;
}

export interface ProfileSuggestion {
  name: string;
  filters: ProfileFilters;
  stats: {
    matches: number;
    avgScore: number;
    bestScore: number;
    /** Listings meeting your minimum net profit. */
    profitable: number;
    medianPrice: number;
    quality: number;
  };
}

export interface SuggestOptions {
  minMatches?: number;
  /** Pseudo-count for shrinkage toward the overall mean. */
  shrinkK?: number;
  minProfit: number;
  count?: number;
  now?: number;
}

const EMPTY: ProfileFilters = createProfile().filters;

/** Size words ("one size", "XL", "W32", "42") make poor search keywords. */
const SIZE_WORD = /^(one|xxs|xs|s|m|l|xl|xxl|xxxl|[2-6]xl|w\d+|l\d+|eu\d+|uk\d+|us\d+|\d+)$/;

function phrasesOf(title: string, brandKey: string | undefined): string[] {
  const brandWords = new Set((brandKey ?? "").split(" ").filter(Boolean));
  const words = (normalizeKey(title) ?? "").split(" ").filter((w) => w.length >= 2 && !STOPWORDS.has(w) && !brandWords.has(w));
  const out = new Set<string>();
  const ok = (w: string) => !SIZE_WORD.test(w) || (/^\d+$/.test(w) && w.length >= 3); // keep model numbers like "501"
  for (let i = 0; i < words.length; i++) {
    if (ok(words[i])) out.add(words[i]);
    if (i + 1 < words.length && ok(words[i]) && ok(words[i + 1])) out.add(`${words[i]} ${words[i + 1]}`);
  }
  return [...out];
}

function roundUp5(v: number): number {
  return Math.max(5, Math.ceil(v / 5) * 5);
}

export function suggestProfiles(rows: SuggestionRow[], opts: SuggestOptions): ProfileSuggestion[] {
  const minMatches = opts.minMatches ?? 6;
  const k = opts.shrinkK ?? 5;
  const count = opts.count ?? 5;
  const now = opts.now ?? Date.now();
  const pool = rows.filter((r) => !r.analysis.excluded && r.analysis.opportunity.value != null);
  if (pool.length < minMatches) return [];
  const globalMean = mean(pool.map((r) => r.analysis.opportunity.value!))!;

  // --- Candidate filters
  const brandCounts = new Map<string, { name: string; n: number }>();
  const phraseCounts = new Map<string, number>(); // "brandKey|phrase" or "|phrase"
  for (const { product: p } of pool) {
    const bk = p.brandKey ?? normalizeKey(p.brand);
    if (bk && p.brand) brandCounts.set(bk, { name: brandCounts.get(bk)?.name ?? p.brand, n: (brandCounts.get(bk)?.n ?? 0) + 1 });
    for (const ph of phrasesOf(p.title, bk)) {
      phraseCounts.set(`|${ph}`, (phraseCounts.get(`|${ph}`) ?? 0) + 1);
      if (bk) phraseCounts.set(`${bk}|${ph}`, (phraseCounts.get(`${bk}|${ph}`) ?? 0) + 1);
    }
  }
  const candidates: { brand?: string; brandKey?: string; phrase?: string }[] = [];
  for (const [bk, { name, n }] of brandCounts) if (n >= minMatches) candidates.push({ brand: name, brandKey: bk });
  for (const [key, n] of phraseCounts) {
    if (n < minMatches) continue;
    const [bk, phrase] = key.split("|");
    if (bk) candidates.push({ brand: brandCounts.get(bk)?.name, brandKey: bk, phrase });
    else if (!brandCounts.has(normalizeKey(phrase) ?? "")) candidates.push({ phrase });
  }

  // --- Evaluate each candidate, with and without a price cap
  const scored: (ProfileSuggestion & { ids: Set<string>; brandKey?: string })[] = [];
  for (const c of candidates) {
    const base: ProfileFilters = { ...EMPTY, brands: c.brand ? [c.brand] : [], keywords: c.phrase ? [c.phrase] : [] };
    const profile = createProfile({ filters: base });
    const matched = pool.filter((r) => matchesFilters(profile, r.product, r.product.shippingPrice ?? 0, now));
    if (matched.length < minMatches) continue;
    const prices = matched.map((r) => r.product.price);
    const caps: (number | undefined)[] = [undefined];
    for (const q of [0.5, 0.75]) {
      const v = quantile(prices, q);
      if (v != null) caps.push(roundUp5(v));
    }
    let best: (typeof scored)[number] | null = null;
    for (const cap of new Set(caps)) {
      const set = cap == null ? matched : matched.filter((r) => r.product.price <= cap);
      if (set.length < minMatches) continue;
      const scores = set.map((r) => r.analysis.opportunity.value!);
      const sum = scores.reduce((a, b) => a + b, 0);
      const quality = (sum + k * globalMean) / (set.length + k);
      if (best && quality <= best.stats.quality) continue;
      const label = [c.brand, c.phrase ? titleCase(c.phrase) : undefined].filter(Boolean).join(" ");
      best = {
        name: cap != null ? `${label} under ${formatMoney(cap, { digits: 0 })}` : label,
        filters: { ...base, priceMax: cap },
        stats: {
          matches: set.length,
          avgScore: round(sum / set.length, 1),
          bestScore: round(Math.max(...scores), 1),
          profitable: set.filter((r) => (r.analysis.profit.netProfit ?? -Infinity) >= opts.minProfit).length,
          medianPrice: round(quantile(set.map((r) => r.product.price), 0.5)!, 2),
          quality: round(quality, 2),
        },
        ids: new Set(set.map((r) => r.product.id)),
        brandKey: c.brandKey,
      };
    }
    if (best) scored.push(best);
  }

  // --- Pick the best distinct ones
  // Equal quality (usually the same listings): prefer the more specific filter (with a brand), which also makes a sharper Vinted search.
  scored.sort(
    (a, b) =>
      b.stats.quality - a.stats.quality ||
      Number(b.filters.brands.length > 0) - Number(a.filters.brands.length > 0) ||
      b.stats.matches - a.stats.matches ||
      a.name.localeCompare(b.name),
  );
  const chosen: typeof scored = [];
  const perBrand = new Map<string, number>();
  for (const s of scored) {
    if (chosen.length >= count) break;
    if (s.stats.quality <= globalMean) break; // no better than the average listing: not worth suggesting
    if (s.brandKey && (perBrand.get(s.brandKey) ?? 0) >= 2) continue;
    const overlapping = chosen.some((c) => {
      let shared = 0;
      for (const id of s.ids) if (c.ids.has(id)) shared++;
      return shared / Math.min(s.ids.size, c.ids.size) >= 0.6;
    });
    if (overlapping) continue;
    chosen.push(s);
    if (s.brandKey) perBrand.set(s.brandKey, (perBrand.get(s.brandKey) ?? 0) + 1);
  }
  return chosen.map(({ name, filters, stats }) => ({ name, filters, stats }));
}

/** Turns a suggestion into a new (unsaved) profile. */
export function profileFromSuggestion(s: ProfileSuggestion, minProfit: number, colour?: string): SearchProfile {
  return createProfile({ name: s.name, filters: structuredClone(s.filters), requirements: { minNetProfit: minProfit }, ...(colour ? { colour } : {}) });
}
