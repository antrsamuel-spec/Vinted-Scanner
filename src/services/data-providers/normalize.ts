import { z } from "zod";
import type { DataSourceKind, ListingStatus, NormalizedListing, ProductCondition } from "@/types";
import { normalizeKey } from "@/utils/text";

/**
 * Validation + normalization layer. Accepts loosely-structured records
 * (JSON exports, CSV rows, feed payloads) and produces NormalizedListing.
 * Common field-name variants are accepted (see FIELD_ALIASES). Anything not
 * present in the record stays undefined/null: no value is ever invented.
 */

type Raw = Record<string, unknown>;

export const FIELD_ALIASES = {
  externalId: ["id", "item_id", "itemid", "external_id", "externalid", "listing_id", "vinted_id"],
  platform: ["platform", "marketplace", "site"],
  url: ["url", "link", "item_url", "listing_url", "permalink"],
  title: ["title", "name", "item_title"],
  description: ["description", "desc", "details"],
  brand: ["brand", "brand_title", "brandtitle", "brand_name"],
  category: ["category", "catalog", "category_title", "catalog_title", "category_name"],
  subcategory: ["subcategory", "sub_category", "subcategory_title"],
  gender: ["gender", "department", "section"],
  size: ["size", "size_title", "sizetitle"],
  condition: ["condition", "item_condition", "condition_title", "status_title"],
  colour: ["colour", "color", "colour_title", "color_title", "color1"],
  material: ["material", "materials", "fabric"],
  location: ["location", "city"],
  country: ["country", "country_code", "country_title"],
  price: ["price", "price_numeric", "amount", "item_price", "listing_price"],
  currency: ["currency", "currency_code"],
  originalPrice: ["original_price", "original_price_numeric", "originalprice", "retail_price"],
  shippingPrice: ["shipping_price", "shipping", "shipping_fee", "shipping_cost", "postage"],
  favourites: ["favourites", "favorites", "favourite_count", "favorite_count", "favourites_count", "favorites_count", "likes", "like_count"],
  views: ["views", "view_count", "views_count"],
  images: ["images", "photos", "image_urls", "photo_urls", "image", "image_url", "photo", "thumbnail"],
  sellerId: ["seller_id", "user_id", "sellerid", "owner_id"],
  sellerName: ["seller_name", "seller", "user_login", "username"],
  listedAt: ["listed_at", "created_at", "created_at_ts", "createdat", "upload_date", "published_at", "posted_at"],
  observedAt: ["observed_at", "observedat", "scraped_at", "captured_at", "fetched_at", "snapshot_at", "timestamp"],
  status: ["listing_status", "availability", "state", "item_status", "status"],
  isSold: ["is_sold", "sold"],
  isReserved: ["is_reserved", "reserved"],
  isClosed: ["is_closed", "closed", "is_hidden"],
} as const;

type FieldName = keyof typeof FIELD_ALIASES;

function lowerKeys(raw: Raw): Raw {
  const out: Raw = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")] = v;
  }
  return out;
}

function pick(raw: Raw, field: FieldName): unknown {
  for (const alias of FIELD_ALIASES[field]) {
    const v = raw[alias];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

/** Extract text from a string, number, or an object like { title } / { name }. */
function text(value: unknown): string | undefined {
  if (value == null) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "object" && !Array.isArray(value)) {
    const o = value as Raw;
    return text(o.title ?? o.name ?? o.label ?? o.value);
  }
  return undefined;
}

/** Parse "12,50 €", "1.299,00", "12.5", 12.5, { amount: "12.50" } into a number. */
export function parseMoney(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "object" && !Array.isArray(value)) {
    const o = value as Raw;
    return parseMoney(o.amount ?? o.value ?? o.numeric);
  }
  if (typeof value !== "string") return undefined;
  let s = value.replace(/[^\d.,-]/g, "");
  if (!s) return undefined;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // The later separator is the decimal separator.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma > -1) {
    const decimals = s.length - lastComma - 1;
    s = decimals === 3 && s.indexOf(",") === lastComma && s.length > 4 ? s.replace(",", "") : s.replace(/,/g, ".");
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? n : undefined;
}

function currencyOf(value: unknown): string | undefined {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const o = value as Raw;
    const c = text(o.currency_code ?? o.currency);
    if (c) return c.toUpperCase();
  }
  if (typeof value === "string") {
    if (value.includes("€")) return "EUR";
    if (value.includes("£")) return "GBP";
    if (value.includes("$")) return "USD";
    if (/z[łl]/i.test(value)) return "PLN";
    if (/k[čc]/i.test(value)) return "CZK";
  }
  return undefined;
}

export function parseCount(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number.parseInt(String(value).replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

/** Parse ISO strings, epoch seconds or epoch milliseconds. */
export function parseTimestamp(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  if (typeof value === "number") return value < 1e12 ? value * 1000 : value;
  if (typeof value === "string") {
    if (/^\d{9,13}$/.test(value.trim())) return parseTimestamp(Number(value.trim()));
    const t = Date.parse(value);
    return Number.isFinite(t) ? t : undefined;
  }
  if (value instanceof Date) return value.getTime();
  return undefined;
}

function parseImages(value: unknown): string[] {
  if (value == null) return [];
  const list: unknown[] = Array.isArray(value) ? value : [value];
  const urls: string[] = [];
  for (const item of list) {
    if (typeof item === "string") {
      for (const part of item.split(/[|\s]+|,(?=\s*https?:)/)) {
        const u = part.trim();
        if (/^https?:\/\//i.test(u)) urls.push(u);
      }
    } else if (item && typeof item === "object") {
      const o = item as Raw;
      const u = text(o.url ?? o.full_size_url ?? o.src ?? o.href);
      if (u && /^https?:\/\//i.test(u)) urls.push(u);
    }
  }
  return [...new Set(urls)];
}

const CONDITION_PATTERNS: Array<[ProductCondition, RegExp]> = [
  ["new_with_tags", /^(brand )?new with tags?$|^nwt$|neuf avec etiquette|neu mit etikett|nuevo con etiqueta|nuovo con cartellino|nowy z metk/],
  ["new_without_tags", /^(brand )?new( without tags?)?$|^nwot$|neuf sans etiquette|neu ohne etikett|nuevo sin etiqueta|nuovo senza cartellino|nowy bez metk/],
  ["very_good", /very good|excellent|like new|tres bon|sehr gut|muy bueno|ottimo|bardzo dobry/],
  ["good", /^good$|bon etat|^gut$|^bueno$|^buono$|^dobry$/],
  ["satisfactory", /satisf|fair|acceptable|zufriedenstellend|aceptable|discreto|zadowalaj/],
];

const VINTED_STATUS_IDS: Record<string, ProductCondition> = {
  "6": "new_with_tags",
  "1": "new_without_tags",
  "2": "very_good",
  "3": "good",
  "4": "satisfactory",
};

export function parseCondition(value: unknown): ProductCondition {
  const v = text(value);
  if (!v) return "unknown";
  if (VINTED_STATUS_IDS[v]) return VINTED_STATUS_IDS[v];
  const key = normalizeKey(v.replace(/_/g, " ")) ?? "";
  if ((Object.keys({ new_with_tags: 1, new_without_tags: 1, very_good: 1, good: 1, satisfactory: 1 }) as string[]).includes(v)) {
    return v as ProductCondition;
  }
  for (const [cond, re] of CONDITION_PATTERNS) if (re.test(key)) return cond;
  return "unknown";
}

const STATUS_PATTERNS: Array<[ListingStatus, RegExp]> = [
  ["sold", /^sold$|^vendu$|^verkauft$|^vendido$|^venduto$|^sprzedan/],
  ["reserved", /^reserved$|^reserve$|^reserviert$/],
  ["unavailable", /^(unavailable|closed|deleted|removed|hidden|inactive|ended)$/],
  ["active", /^(active|available|on sale|for sale|open|live)$/],
];

function parseListingStatus(raw: Raw): { status: ListingStatus; reported: boolean } {
  const truthy = (v: unknown) => v === true || v === 1 || v === "1" || (typeof v === "string" && /^(true|yes)$/i.test(v));
  const falsy = (v: unknown) => v === false || v === 0 || v === "0" || (typeof v === "string" && /^(false|no)$/i.test(v));
  const sold = pick(raw, "isSold");
  if (truthy(sold)) return { status: "sold", reported: true };
  const reserved = pick(raw, "isReserved");
  if (truthy(reserved)) return { status: "reserved", reported: true };
  const closed = pick(raw, "isClosed");
  if (truthy(closed)) return { status: "unavailable", reported: true };
  for (const alias of FIELD_ALIASES.status) {
    const v = text(raw[alias]);
    if (!v) continue;
    const key = normalizeKey(v) ?? "";
    for (const [status, re] of STATUS_PATTERNS) if (re.test(key)) return { status, reported: true };
  }
  if (falsy(sold) || falsy(closed)) return { status: "active", reported: true };
  // A record present in a listing export is assumed active, but this is not a reported status.
  return { status: "active", reported: false };
}

/** Pull the numeric item id out of a Vinted-style URL (/items/123456-...). */
export function idFromUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const m = url.match(/\/items\/(\d+)/);
  return m?.[1];
}

const NormalizedListingSchema = z.object({
  platform: z.string().min(1),
  externalId: z.string().min(1).optional(),
  url: z.string().url().optional(),
  title: z.string().min(1, "missing title"),
  price: z.number({ error: "missing or invalid price" }).nonnegative().max(1_000_000),
  currency: z.string().length(3),
  originalPrice: z.number().nonnegative().optional(),
  shippingPrice: z.number().nonnegative().max(10_000).optional(),
  favourites: z.number().int().nonnegative().nullable(),
  views: z.number().int().nonnegative().nullable(),
  listedAt: z.number().int().positive().optional(),
  observedAt: z.number().int().positive(),
  images: z.array(z.string()),
});

export interface NormalizeOptions {
  source: DataSourceKind;
  sourceLabel?: string;
  defaultCurrency: string;
  /** Used when a record has no observation timestamp of its own. */
  observedAt: number;
  defaultPlatform?: string;
}

export type NormalizeResult = { ok: true; listing: NormalizedListing } | { ok: false; reason: string };

export function normalizeRecord(input: unknown, opts: NormalizeOptions): NormalizeResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, reason: "record is not an object" };
  const nested = input as Raw;
  // Flatten common nested objects (user/seller) so aliases can reach them.
  const raw = lowerKeys(nested);
  const user = (raw.user ?? raw.owner) as Raw | undefined;
  if (user && typeof user === "object") {
    raw.seller_id ??= user.id;
    raw.seller_name ??= user.login ?? user.name;
    raw.city ??= user.city;
    raw.country ??= user.country_code ?? user.country_title;
  }

  const rawPrice = pick(raw, "price");
  const price = parseMoney(rawPrice);
  const url = text(pick(raw, "url"));
  const absoluteUrl = url && /^https?:\/\//i.test(url) ? url : undefined;
  const externalId = text(pick(raw, "externalId")) ?? idFromUrl(absoluteUrl);
  const observedAt = parseTimestamp(pick(raw, "observedAt")) ?? opts.observedAt;
  let listedAt = parseTimestamp(pick(raw, "listedAt"));
  if (listedAt !== undefined && listedAt > observedAt + 5 * 60_000) listedAt = undefined; // listing date in the future: discard
  const { status, reported } = parseListingStatus(raw);

  const candidate = {
    platform: (text(pick(raw, "platform")) ?? opts.defaultPlatform ?? "vinted").toLowerCase(),
    externalId,
    url: absoluteUrl,
    title: text(pick(raw, "title")) ?? "",
    price: price as number,
    currency: (text(pick(raw, "currency")) ?? currencyOf(rawPrice) ?? opts.defaultCurrency).toUpperCase(),
    originalPrice: parseMoney(pick(raw, "originalPrice")),
    shippingPrice: parseMoney(pick(raw, "shippingPrice")),
    favourites: parseCount(pick(raw, "favourites")),
    views: parseCount(pick(raw, "views")),
    listedAt,
    observedAt,
    images: parseImages(pick(raw, "images")),
  };

  const parsed = NormalizedListingSchema.safeParse(candidate);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, reason: `${issue.path.join(".") || "record"}: ${issue.message}` };
  }

  const listing: NormalizedListing = {
    ...parsed.data,
    description: text(pick(raw, "description")),
    brand: text(pick(raw, "brand")),
    category: text(pick(raw, "category")),
    subcategory: text(pick(raw, "subcategory")),
    gender: text(pick(raw, "gender")),
    size: text(pick(raw, "size")),
    condition: parseCondition(pick(raw, "condition") ?? (reported ? undefined : raw.status)),
    colour: text(pick(raw, "colour")),
    material: text(pick(raw, "material")),
    location: text(pick(raw, "location")),
    country: text(pick(raw, "country")),
    sellerId: text(pick(raw, "sellerId")),
    sellerName: text(pick(raw, "sellerName")),
    status,
    statusReported: reported,
    source: opts.source,
    sourceLabel: opts.sourceLabel,
  };
  return { ok: true, listing };
}
