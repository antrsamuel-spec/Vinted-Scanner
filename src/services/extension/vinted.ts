import type { Product, ProfileFilters, SearchProfile } from "@/types";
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
export function buildSearchUrl(domain: string, filters: ProfileFilters): string | null {
  if (!isVintedHost(domain)) return null;
  const params = new URLSearchParams();
  const text = searchTextFor(filters);
  if (text) params.set("search_text", text);
  if (filters.priceMin != null) params.set("price_from", String(filters.priceMin));
  if (filters.priceMax != null) params.set("price_to", String(filters.priceMax));
  params.set("order", "newest_first");
  return `https://${domain}/catalog?${params.toString()}`;
}

export interface PlannedSearch {
  profileId: string;
  label: string;
  url: string;
}

/** The searches "Run my searches" opens: one per active profile that has search text. */
export function plannedSearches(domain: string, profiles: SearchProfile[], max = 10): { searches: PlannedSearch[]; skipped: string[] } {
  const searches: PlannedSearch[] = [];
  const skipped: string[] = [];
  for (const p of profiles) {
    if (!p.active) continue;
    const url = searchTextFor(p.filters) ? buildSearchUrl(domain, p.filters) : null;
    if (!url || searches.length >= max) skipped.push(p.name);
    else searches.push({ profileId: p.id, label: p.name, url });
  }
  return { searches, skipped };
}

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
