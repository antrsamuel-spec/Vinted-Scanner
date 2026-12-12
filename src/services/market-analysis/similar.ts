import type { Product, SimilarMatch } from "@/types";
import { median, round } from "@/utils/stats";

/**
 * Similar-title matching: finds listings whose titles describe the same or a
 * very similar item, so a resale price can be taken from what those exact items
 * are listed for.
 *
 * Titles are reduced to word sets (lower case, accents/punctuation removed,
 * apostrophes dropped so "Levi's" = "Levis", simple plural stripping, filler
 * words removed) plus the brand's words. Similarity is the Dice coefficient
 * 2·|A∩B| / (|A|+|B|): 1 for identical sets, 0 for nothing in common.
 * Listings with a different known brand, a different currency, the product
 * itself and its detected re-posts never count.
 */

export const STOPWORDS = new Set([
  // English
  "the", "and", "with", "for", "from", "size", "new", "used", "very", "good", "condition", "great", "nice", "item", "only", "worn", "never", "excellent", "perfect",
  // French
  "de", "la", "le", "les", "et", "avec", "pour", "taille", "neuf", "tres", "bon", "etat", "en", "du", "des", "un", "une",
  // German
  "der", "die", "das", "und", "mit", "fur", "gr", "grosse", "neu", "wie", "sehr", "gut", "zustand", "ein", "eine",
  // Spanish / Italian / Dutch
  "el", "los", "las", "con", "talla", "nuevo", "nueva", "di", "il", "con", "taglia", "nuovo", "nuova", "het", "een", "met", "maat", "nieuw",
]);

function stem(token: string): string {
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

/** The comparable word set of a title (and brand). */
export function titleTokens(title: string | undefined, brand?: string): Set<string> {
  const out = new Set<string>();
  for (const src of [title, brand]) {
    if (!src) continue;
    const key = src
      .replace(/['’`´]/g, "")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
    for (const raw of key.split(" ")) {
      if (!raw) continue;
      if (raw.length < 2 && !/\d/.test(raw)) continue;
      if (STOPWORDS.has(raw)) continue;
      out.add(stem(raw));
    }
  }
  return out;
}

export function titleSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared += 1;
  return (2 * shared) / (a.size + b.size);
}

export interface SimilarResult {
  count: number;
  median: number;
  avgSimilarity: number;
  /** Closest matches first (at most 10), for display. */
  top: SimilarMatch[];
}

export class SimilarTitleIndex {
  private items: { p: Product; tokens: Set<string> }[] = [];
  private postings = new Map<string, number[]>();

  constructor(products: Product[]) {
    for (const p of products) {
      if (p.duplicateOf) continue;
      const tokens = titleTokens(p.title, p.brand);
      if (tokens.size === 0) continue;
      const idx = this.items.length;
      this.items.push({ p, tokens });
      for (const t of tokens) {
        let list = this.postings.get(t);
        if (!list) this.postings.set(t, (list = []));
        list.push(idx);
      }
    }
  }

  /** Listings similar to `product` (at or above `threshold`), or null when there are none. */
  find(product: Product, threshold: number): SimilarResult | null {
    const tokens = titleTokens(product.title, product.brand);
    if (tokens.size === 0) return null;
    const shared = new Map<number, number>();
    for (const t of tokens) for (const i of this.postings.get(t) ?? []) shared.set(i, (shared.get(i) ?? 0) + 1);

    const matches: SimilarMatch[] = [];
    for (const [i, n] of shared) {
      const { p, tokens: other } = this.items[i];
      if (p.id === product.id || p.duplicateOf === product.id || product.duplicateOf === p.id) continue;
      if (p.currency !== product.currency) continue;
      if (product.brandKey && p.brandKey && product.brandKey !== p.brandKey) continue;
      const sim = (2 * n) / (tokens.size + other.size);
      if (sim + 1e-9 < threshold) continue;
      matches.push({ id: p.id, title: p.title, price: p.price, similarity: round(sim, 3) });
    }
    if (matches.length === 0) return null;
    matches.sort((a, b) => b.similarity - a.similarity || a.price - b.price || a.id.localeCompare(b.id));
    return {
      count: matches.length,
      median: median(matches.map((m) => m.price))!,
      avgSimilarity: round(matches.reduce((s, m) => s + m.similarity, 0) / matches.length, 3),
      top: matches.slice(0, 10),
    };
  }
}

/** Search text for finding the same item on Vinted: brand plus the title's meaningful words (max 8). */
export function priceCheckQuery(product: Pick<Product, "title" | "brand">): string {
  const words: string[] = [];
  const seen = new Set<string>();
  const push = (w: string) => {
    const k = w.toLowerCase();
    if (!seen.has(k) && words.length < 8) {
      seen.add(k);
      words.push(w);
    }
  };
  if (product.brand && !product.title.toLowerCase().includes(product.brand.toLowerCase())) push(product.brand);
  for (const w of product.title.replace(/[^\p{L}\p{N}'’\- ]+/gu, " ").split(/\s+/)) {
    if (!w) continue;
    const plain = w.toLowerCase().replace(/['’]/g, "");
    if (STOPWORDS.has(plain) || (plain.length < 2 && !/\d/.test(plain))) continue;
    push(w);
  }
  return words.join(" ");
}
