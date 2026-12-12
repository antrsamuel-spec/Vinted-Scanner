/**
 * DEMO DATA: SYNTHETIC, FOR EXPLORING THE APP ONLY.
 *
 * Generates fictional listings with a seeded random generator. Records are
 * tagged `source: "demo"` and platform "demo", have no URLs, and are shown
 * with a DEMO badge everywhere. They are never mixed into real imports and can
 * be removed in one click (Data Sources → Remove demo data).
 * Nothing here is real marketplace data.
 */
import type { NormalizedListing, ProductCondition } from "@/types";

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface CategoryDef {
  name: string;
  base: number;
  sizes: string[];
  items: string[];
  gender: string;
}

const CATEGORIES: CategoryDef[] = [
  { name: "Jeans", base: 26, sizes: ["W28", "W30", "W32", "W34", "W36"], items: ["straight jeans", "slim jeans", "relaxed jeans", "bootcut jeans"], gender: "Men" },
  { name: "Sneakers", base: 48, sizes: ["38", "39", "40", "41", "42", "43", "44"], items: ["low-top sneakers", "running shoes", "retro trainers", "high-tops"], gender: "Unisex" },
  { name: "Jackets", base: 55, sizes: ["S", "M", "L", "XL"], items: ["puffer jacket", "fleece jacket", "rain jacket", "bomber jacket"], gender: "Men" },
  { name: "Hoodies", base: 30, sizes: ["XS", "S", "M", "L", "XL"], items: ["logo hoodie", "zip hoodie", "oversized hoodie"], gender: "Unisex" },
  { name: "Dresses", base: 24, sizes: ["XS", "S", "M", "L"], items: ["midi dress", "summer dress", "knit dress", "wrap dress"], gender: "Women" },
  { name: "Bags", base: 42, sizes: ["One size"], items: ["tote bag", "crossbody bag", "backpack", "shoulder bag"], gender: "Women" },
];

/** Fictional brand names, with a popularity factor and price multiplier. */
const BRANDS: Array<{ name: string; pop: number; mult: number; cats: string[] }> = [
  { name: "Northline", pop: 1.8, mult: 1.6, cats: ["Jackets", "Hoodies", "Bags"] },
  { name: "Denimworks", pop: 1.4, mult: 1.1, cats: ["Jeans", "Jackets"] },
  { name: "Stride", pop: 2.0, mult: 1.4, cats: ["Sneakers", "Hoodies"] },
  { name: "Maison Vale", pop: 1.2, mult: 1.9, cats: ["Dresses", "Bags", "Jackets"] },
  { name: "Basics Co", pop: 0.6, mult: 0.6, cats: ["Jeans", "Hoodies", "Dresses", "Sneakers"] },
  { name: "Arcade", pop: 1.0, mult: 1.0, cats: ["Sneakers", "Hoodies", "Jackets"] },
  { name: "Fjordwear", pop: 1.5, mult: 1.3, cats: ["Jackets", "Bags"] },
  { name: "Lumen", pop: 0.8, mult: 0.9, cats: ["Dresses", "Jeans", "Bags"] },
];

const CONDITIONS: Array<[ProductCondition, string, number, number]> = [
  ["new_with_tags", "New with tags", 1.25, 0.12],
  ["new_without_tags", "New without tags", 1.1, 0.13],
  ["very_good", "Very good", 1.0, 0.4],
  ["good", "Good", 0.8, 0.27],
  ["satisfactory", "Satisfactory", 0.55, 0.08],
];

const COLOURS = ["Black", "Blue", "Grey", "White", "Green", "Beige", "Red", "Navy"];
const CITIES = ["Paris", "Lyon", "Berlin", "Munich", "Madrid", "Milan", "Vienna", "Brussels", "Warsaw", "Amsterdam"];

export interface DemoOptions {
  count?: number;
  seed?: number;
  now?: number;
}

export function generateDemoListings({ count = 240, seed = 42, now = Date.now() }: DemoOptions = {}): NormalizedListing[] {
  const rnd = mulberry32(seed);
  const pickOne = <T,>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];
  const HOUR = 3_600_000;
  const out: NormalizedListing[] = [];

  for (let i = 0; i < count; i++) {
    const brand = pickOne(BRANDS);
    const catName = pickOne(brand.cats);
    const cat = CATEGORIES.find((c) => c.name === catName)!;
    let r = rnd();
    let cond = CONDITIONS[0];
    for (const c of CONDITIONS) {
      if (r < c[3]) {
        cond = c;
        break;
      }
      r -= c[3];
    }
    const fair = cat.base * brand.mult * cond[2] * (0.85 + rnd() * 0.3);
    const priceRatio = 0.45 + rnd() * 0.95;
    const price = Math.max(3, Math.round(fair * priceRatio));
    const value = fair / price;
    const rate = brand.pop * Math.pow(value, 1.4) * (0.4 + rnd() * 2.2); // favourites per day
    const ageH = rnd() < 0.3 ? rnd() * 24 : 24 + rnd() * 24 * 9;
    const listedAt = now - ageH * HOUR;
    const hasListingDate = rnd() > 0.12;
    const item = pickOne(cat.items);
    const size = pickOne(cat.sizes);
    const colour = pickOne(COLOURS);
    const seller = `demo_seller_${Math.floor(rnd() * 90)}`;
    const city = pickOne(CITIES);
    const viewsPerFav = rnd() > 0.3 ? 8 + rnd() * 10 : null;
    // Probability-of-sale per day grows with value and popularity.
    const sellDaily = Math.min(0.6, 0.03 * brand.pop * value * value);
    const dropAt = rnd() < 0.18 ? listedAt + ageH * HOUR * (0.3 + rnd() * 0.5) : null;
    const dropFactor = 0.75 + rnd() * 0.15;

    // Observation times: every ~6h over the last 4 days (or since first discovery).
    const firstObs = Math.max(listedAt + rnd() * 3 * HOUR, now - 96 * HOUR);
    const times: number[] = [];
    for (let t = firstObs; t <= now; t += (5 + rnd() * 2) * HOUR) times.push(Math.round(t));
    if (times.length === 0 || now - times[times.length - 1] > HOUR) times.push(now - Math.round(rnd() * 20 * 60_000));

    let soldAt: number | null = null;
    let cursor = listedAt;
    while (cursor < now) {
      if (rnd() < sellDaily / 4) {
        soldAt = cursor;
        break;
      }
      cursor += 6 * HOUR;
    }

    const description =
      rnd() > 0.25
        ? `${cond[1]} ${item} from ${brand.name}. Size ${size}, colour ${colour.toLowerCase()}. Smoke-free home, fast shipping.`
        : undefined;
    const originalPrice = rnd() < 0.15 ? Math.round(fair * 2.2) : undefined;

    for (const t of times) {
      if (t < listedAt) continue;
      const days = (t - listedAt) / (24 * HOUR);
      const favs = Math.floor(rate * days * (0.9 + 0.2 * rnd()) + (days > 0.05 ? 1 : 0));
      const currentPrice = dropAt && t >= dropAt ? Math.max(3, Math.round(price * dropFactor)) : price;
      const sold = soldAt != null && t >= soldAt;
      out.push({
        platform: "demo",
        externalId: `demo-${seed}-${i}`,
        title: `${brand.name} ${item} ${size}`,
        description,
        brand: brand.name,
        category: cat.name,
        gender: cat.gender,
        size,
        condition: cond[0],
        colour,
        location: city,
        country: undefined,
        price: currentPrice,
        currency: "EUR",
        originalPrice,
        shippingPrice: undefined,
        favourites: favs,
        views: viewsPerFav != null ? Math.floor(favs * viewsPerFav + days * 6) : null,
        images: [],
        sellerId: seller,
        sellerName: seller.replace("demo_", ""),
        listedAt: hasListingDate ? Math.round(listedAt) : undefined,
        status: sold ? "sold" : "active",
        statusReported: true,
        observedAt: t,
        source: "demo",
        sourceLabel: "Synthetic demo data",
      });
      if (sold) break;
    }
  }
  return out;
}
