import type { Product, ProfileFilters } from "@/types";
import { priceCheckQuery } from "@/services/market-analysis/similar";

/** Vinted sites the extension is allowed to run on (must match extension/manifest.json). */
export const VINTED_DOMAINS: { host: string; label: string }[] = [
  { host: "www.vinted.at", label: "Austria (vinted.at)" },
  { host: "www.vinted.be", label: "Belgium (vinted.be)" },
  { host: "www.vinted.hr", label: "Croatia (vinted.hr)" },
  { host: "www.vinted.cz", label: "Czechia (vinted.cz)" },
  { host: "www.vinted.dk", label: "Denmark (vinted.dk)" },
  { host: "www.vinted.fi", label: "Finland (vinted.fi)" },
  { host: "www.vinted.fr", label: "France (vinted.fr)" },
  { host: "www.vinted.de", label: "Germany (vinted.de)" },
  { host: "www.vinted.gr", label: "Greece (vinted.gr)" },
  { host: "www.vinted.hu", label: "Hungary (vinted.hu)" },
  { host: "www.vinted.ie", label: "Ireland (vinted.ie)" },
  { host: "www.vinted.it", label: "Italy (vinted.it)" },
  { host: "www.vinted.lt", label: "Lithuania (vinted.lt)" },
  { host: "www.vinted.lu", label: "Luxembourg (vinted.lu)" },
  { host: "www.vinted.nl", label: "Netherlands (vinted.nl)" },
  { host: "www.vinted.pl", label: "Poland (vinted.pl)" },
  { host: "www.vinted.pt", label: "Portugal (vinted.pt)" },
  { host: "www.vinted.ro", label: "Romania (vinted.ro)" },
  { host: "www.vinted.sk", label: "Slovakia (vinted.sk)" },
  { host: "www.vinted.si", label: "Slovenia (vinted.si)" },
  { host: "www.vinted.es", label: "Spain (vinted.es)" },
  { host: "www.vinted.se", label: "Sweden (vinted.se)" },
  { host: "www.vinted.co.uk", label: "United Kingdom (vinted.co.uk)" },
  { host: "www.vinted.com", label: "International (vinted.com)" },
];

export function isVintedHost(host: string): boolean {
  return VINTED_DOMAINS.some((d) => d.host === host);
}

/** True for https links to a Vinted listing page. */
export function isVintedItemUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && isVintedHost(u.hostname) && /^\/items\/\d+/.test(u.pathname);
  } catch {
    return false;
  }
}

/** The text Vinted is searched for: the profile's own search text, else its keywords plus its brand when there is exactly one. */
export function searchTextFor(filters: ProfileFilters): string {
  if (filters.searchText?.trim()) return filters.searchText.replace(/\s+/g, " ").trim();
  const parts = [...filters.keywords];
  if (filters.brands.length === 1 && !parts.some((k) => k.toLowerCase().includes(filters.brands[0].toLowerCase()))) parts.unshift(filters.brands[0]);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/**
 * Builds an ordinary Vinted search link (newest first). Vinted's own brand, size and
 * category filters use internal ids, so only the search text and price range are
 * carried over; every other profile filter is applied inside Vinted Scout.
 */
export function buildSearchUrl(domain: string, filters: ProfileFilters, page = 1): string | null {
  if (!isVintedHost(domain)) return null;
  const params = new URLSearchParams();
  const text = searchTextFor(filters);
  if (text) params.set("search_text", text);
  if (filters.priceMin != null) params.set("price_from", String(filters.priceMin));
  if (filters.priceMax != null) params.set("price_to", String(filters.priceMax));
  params.set("order", "newest_first");
  if (page > 1) params.set("page", String(Math.floor(page)));
  return `https://${domain}/catalog?${params.toString()}`;
}

export interface PlannedSearch {
  /** The typed query this page belongs to. */
  query: string;
  label: string;
  url: string;
}

/** Most result pages one run opens (the extension enforces the same cap). */
export const MAX_PAGES_PER_RUN = 30;

export interface VintedQuery {
  /** One or more searches, separated by commas. */
  text: string;
  priceMin?: number;
  priceMax?: number;
}

/** Split "levis 501, carhartt jacket" into distinct, trimmed searches. */
export function splitQueries(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(",")) {
    const q = raw.trim().replace(/\s+/g, " ");
    const key = q.toLowerCase();
    if (q && !seen.has(key)) {
      seen.add(key);
      out.push(q);
    }
  }
  return out;
}

/**
 * Result pages to open for a query: `pages` per search, page 1 of every search first,
 * then page 2 and so on, so a run stopped early still covers every search. Capped at `maxTotal`.
 */
export function planQueryPages(domain: string, q: VintedQuery, pages = 1, maxTotal = MAX_PAGES_PER_RUN): PlannedSearch[] {
  if (!isVintedHost(domain)) return [];
  const n = Math.max(1, Math.min(10, Math.floor(pages)));
  const queries = splitQueries(q.text);
  const out: PlannedSearch[] = [];
  for (let page = 1; page <= n; page++) {
    for (const text of queries) {
      if (out.length >= maxTotal) return out;
      const url = buildSearchUrl(domain, { ...EMPTY_FILTERS, searchText: text, priceMin: q.priceMin, priceMax: q.priceMax }, page);
      if (url) out.push({ query: text, label: page > 1 ? `${text} · page ${page}` : text, url });
    }
  }
  return out;
}

const EMPTY_FILTERS: ProfileFilters = {
  keywords: [], excludeKeywords: [], brands: [], categories: [], subcategories: [], sizes: [], conditions: [], colours: [], materials: [], genders: [], locations: [],
};

/**
 * Vinted search for listings like this one (its brand and title words, Vinted's
 * relevance order). The captured results become similar-title matches for the
 * resale estimate.
 */
export function buildPriceCheckUrl(domain: string, product: Pick<Product, "title" | "brand">): string | null {
  if (!isVintedHost(domain)) return null;
  const q = priceCheckQuery(product);
  if (!q) return null;
  return `https://${domain}/catalog?${new URLSearchParams({ search_text: q }).toString()}`;
}
