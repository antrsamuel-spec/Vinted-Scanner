import { beforeEach, describe, expect, it } from "vitest";
import "../../../extension/vinted-parse.js";
import { normalizeRecord } from "@/services/data-providers/normalize";
import { db } from "@/database/db";
import { createProfile } from "@/config/defaults";
import { buildSearchUrl, isVintedItemUrl, planQueryPages, searchTextFor, splitQueries } from "./vinted";
import { ingestCaptured } from "./bridge";

interface ParseApi {
  isItemLike(o: unknown): boolean;
  recordsFromJson(json: unknown, ctx?: { origin?: string; label?: string; observedAt?: string }): Record<string, unknown>[];
  jsonFromRscText(text: string): unknown[];
  contextLabel(url: string): string | undefined;
  parseCardLabel(label: string): Record<string, string | undefined>;
}
const P = (globalThis as unknown as { VintedScoutParse: ParseApi }).VintedScoutParse;

const OBSERVED = "2026-12-12T10:00:00.000Z";
const PHOTO_TS = Date.parse("2026-12-12T02:00:00Z") / 1000;

/** Shape of an item in a Vinted catalog response (fields as Vinted's web app receives them). */
function vintedItem(over: Record<string, unknown> = {}) {
  return {
    id: 5123456789,
    title: "Levi's 501 jeans",
    price: { amount: "18.0", currency_code: "EUR" },
    is_visible: true,
    brand_title: "Levi's",
    path: "/items/5123456789-levis-501-jeans",
    url: "https://www.vinted.de/items/5123456789-levis-501-jeans",
    user: { id: 77, login: "anna_s", profile_url: "https://www.vinted.de/member/77" },
    photo: { url: "https://images1.vinted.net/t/abc/f800/1.jpeg", high_resolution: { timestamp: PHOTO_TS } },
    favourite_count: 23,
    is_favourite: false,
    view_count: 0,
    size_title: "W32",
    status: "Very good",
    service_fee: { amount: "1.6", currency_code: "EUR" },
    ...over,
  };
}

describe("extension parser", () => {
  it("finds listing objects anywhere in a response and ignores other objects", () => {
    const json = { items: [vintedItem(), vintedItem({ id: 2, title: "Nike Air Max", path: "/items/2-nike" })], pagination: { current_page: 1 }, users: [{ id: 5, login: "x" }] };
    const recs = P.recordsFromJson(json, { origin: "https://www.vinted.de", observedAt: OBSERVED });
    expect(recs.map((r) => r.id)).toEqual(["5123456789", "2"]);
    expect(P.isItemLike({ id: 5, login: "x" })).toBe(false);
    expect(P.isItemLike({ id: 9, title: "Banner", url: "/help" })).toBe(false);
  });

  it("deduplicates the same listing appearing twice in one payload", () => {
    const recs = P.recordsFromJson({ a: [vintedItem()], b: { promoted: [vintedItem()] } }, { observedAt: OBSERVED });
    expect(recs).toHaveLength(1);
  });

  it("maps Vinted fields without inventing missing ones", () => {
    const [r] = P.recordsFromJson({ items: [vintedItem()] }, { origin: "https://www.vinted.de", label: "Search: levis 501", observedAt: OBSERVED });
    expect(r).toMatchObject({
      platform: "vinted",
      id: "5123456789",
      url: "https://www.vinted.de/items/5123456789-levis-501-jeans",
      title: "Levi's 501 jeans",
      price: "18.0",
      currency: "EUR",
      brand: "Levi's",
      size: "W32",
      condition: "Very good",
      category: "Search: levis 501",
      favourites: 23,
      seller_id: "77",
      seller_name: "anna_s",
      listed_at: "2026-12-12T02:00:00.000Z",
      observed_at: OBSERVED,
    });
    // view_count 0 in search results means "not provided", so it must not become a real zero.
    expect(r).not.toHaveProperty("views");
    expect(r).not.toHaveProperty("description");
  });

  it("builds absolute URLs from relative paths and keeps real view counts", () => {
    const [r] = P.recordsFromJson({ items: [vintedItem({ url: undefined, view_count: 140 })] }, { origin: "https://www.vinted.fr", observedAt: OBSERVED });
    expect(r.url).toBe("https://www.vinted.fr/items/5123456789-levis-501-jeans");
    expect(r.views).toBe(140);
  });

  it("produces records the app's normalizer accepts", () => {
    const [r] = P.recordsFromJson({ items: [vintedItem({ is_reserved: true })] }, { origin: "https://www.vinted.de", label: "Search: levis 501", observedAt: OBSERVED });
    const res = normalizeRecord(r, { source: "extension", defaultCurrency: "EUR", observedAt: Date.parse(OBSERVED) });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.listing).toMatchObject({
      platform: "vinted",
      externalId: "5123456789",
      price: 18,
      currency: "EUR",
      condition: "very_good",
      favourites: 23,
      views: null,
      status: "reserved",
      category: "Search: levis 501",
      listedAt: Date.parse("2026-12-12T02:00:00Z"),
      observedAt: Date.parse(OBSERVED),
      source: "extension",
    });
  });

  it("derives the grouping label from the page URL", () => {
    expect(P.contextLabel("https://www.vinted.de/catalog?search_text=Levis%20%20501&order=newest_first")).toBe("Search: levis 501");
    expect(P.contextLabel("https://www.vinted.fr/catalog/257-mens-jeans?page=2")).toBe("Catalog: mens jeans");
    expect(P.contextLabel("https://www.vinted.fr/items/123-abc")).toBeUndefined();
  });

  it("reads item JSON embedded in server-component payload lines", () => {
    const text = `0:["$","div",null]\n1a:${JSON.stringify({ catalogItems: [vintedItem()] })}\n2:I["chunk.js"]`;
    const parsed = P.jsonFromRscText(text);
    expect(P.recordsFromJson(parsed, { observedAt: OBSERVED })).toHaveLength(1);
  });

  it("parses a result card label as a fallback", () => {
    expect(P.parseCardLabel("Levi's 501, brand: Levi's, condition: Very good, size: W32, €18.00, €19.60 includes Buyer Protection")).toEqual({
      title: "Levi's 501",
      brand: "Levi's",
      condition: "Very good",
      size: "W32",
      price: "€18.00",
    });
    expect(P.parseCardLabel("Pull, marque: Zara, 12,50 €").price).toBe("12,50 €");
  });
});

describe("Vinted search links", () => {
  const filters = { ...createProfile().filters, keywords: ["501"], brands: ["Levi's"], priceMin: 5, priceMax: 30 };

  it("carries keywords, a single brand and the price range", () => {
    expect(searchTextFor(filters)).toBe("Levi's 501");
    const url = new URL(buildSearchUrl("www.vinted.de", filters)!);
    expect(url.origin).toBe("https://www.vinted.de");
    expect(url.pathname).toBe("/catalog");
    expect(url.searchParams.get("search_text")).toBe("Levi's 501");
    expect(url.searchParams.get("price_from")).toBe("5");
    expect(url.searchParams.get("price_to")).toBe("30");
    expect(url.searchParams.get("order")).toBe("newest_first");
  });

  it("rejects unknown domains", () => {
    expect(buildSearchUrl("evil.example.com", filters)).toBeNull();
  });

  it("plans result pages per search, page 1 of every search first, within the cap", () => {
    const searches = planQueryPages("www.vinted.de", { text: "levis 501,  carhartt jacket, Levis 501", priceMax: 20 }, 3);
    expect(searches.map((s) => s.label)).toEqual(["levis 501", "carhartt jacket", "levis 501 · page 2", "carhartt jacket · page 2", "levis 501 · page 3", "carhartt jacket · page 3"]);
    const first = new URL(searches[0].url);
    expect(first.searchParams.get("search_text")).toBe("levis 501");
    expect(first.searchParams.get("price_to")).toBe("20");
    expect(first.searchParams.get("page")).toBeNull();
    expect(new URL(searches[5].url).searchParams.get("page")).toBe("3");
    expect(planQueryPages("www.vinted.de", { text: "a, b, c" }, 5, 7)).toHaveLength(7);
    expect(planQueryPages("evil.example.com", { text: "a" }, 1)).toEqual([]);
    expect(splitQueries(" , ")).toEqual([]);
  });

  it("recognises Vinted listing links only", () => {
    expect(isVintedItemUrl("https://www.vinted.de/items/123-x")).toBe(true);
    expect(isVintedItemUrl("https://www.vinted.de/catalog?x=1")).toBe(false);
    expect(isVintedItemUrl("https://vinted.de.evil.com/items/1")).toBe(false);
    expect(isVintedItemUrl(undefined)).toBe(false);
  });
});

describe("storing captured listings", () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it("ingests valid records, rejects invalid ones and updates on re-capture", async () => {
    const [rec] = P.recordsFromJson({ items: [vintedItem()] }, { origin: "https://www.vinted.de", label: "Search: levis 501", observedAt: OBSERVED });
    const first = await ingestCaptured([
      { key: "a", record: rec },
      { key: "b", record: { id: "9", title: "No price" } },
    ]);
    expect(first.accepted).toHaveLength(1);
    expect(first.rejected).toBe(1);
    expect(first.created).toBe(1);

    const later = { ...rec, favourites: 31, observed_at: "2026-12-12T16:00:00.000Z" };
    const second = await ingestCaptured([{ key: "c", record: later }]);
    expect(second.updated).toBe(1);

    const p = await db.products.get("vinted:5123456789");
    expect(p).toMatchObject({ source: "extension", favourites: 31, observationCount: 2, url: "https://www.vinted.de/items/5123456789-levis-501-jeans" });
    expect(await db.snapshots.where("productId").equals("vinted:5123456789").count()).toBe(2);
    expect(await db.imports.count()).toBe(2);
  });
});
