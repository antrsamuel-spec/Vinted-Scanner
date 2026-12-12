import type { DemandSignals, Metric, Product, ProductSnapshot } from "@/types";
import type { PopularityIndex } from "@/services/market-analysis/popularity";
import { round } from "@/utils/stats";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const unavailable = (note: string): Metric => ({ value: null, provenance: "unavailable", note });

function favouriteSnapshots(snapshots: ProductSnapshot[]): Array<{ at: number; fav: number }> {
  return snapshots
    .filter((s) => s.favourites != null)
    .map((s) => ({ at: s.observedAt, fav: s.favourites as number }))
    .sort((a, b) => a.at - b.at);
}

/**
 * Favourites gained during the last `windowHours`, measured at the latest observation.
 *
 * Valid only when it can actually be verified:
 *  a) the listing was created within the window (it started at 0 favourites), or
 *  b) there is an observation close to the start of the window (within 25% of
 *     the window, minimum 10 minutes).
 * A single snapshot can never prove growth.
 */
export function favouritesGained(product: Product, snapshots: ProductSnapshot[], windowHours: number): Metric {
  const favs = favouriteSnapshots(snapshots);
  if (favs.length === 0) return unavailable("No favourite counts observed.");
  const latest = favs[favs.length - 1];
  const windowMs = windowHours * HOUR;
  const start = latest.at - windowMs;
  if (product.listedAt != null && product.listedAt >= start) {
    return { value: latest.fav, provenance: "derived", note: `Listing is younger than ${windowHours}h, so all ${latest.fav} favourites were gained within the window.` };
  }
  const tolerance = Math.max(10 * 60_000, windowMs * 0.25);
  let best: { at: number; fav: number } | undefined;
  for (const s of favs) {
    if (s.at >= latest.at) break;
    if (Math.abs(s.at - start) <= tolerance && (!best || Math.abs(s.at - start) < Math.abs(best.at - start))) best = s;
  }
  if (!best) {
    return unavailable(`Needs an observation from about ${windowHours}h before the latest one${favs.length < 2 ? " (only one observation so far)" : ""}.`);
  }
  const spanH = (latest.at - best.at) / HOUR;
  return { value: latest.fav - best.fav, provenance: "derived", note: `Measured between observations ${round(spanH, 1)}h apart.` };
}

export function computeDemandSignals(product: Product, snapshots: ProductSnapshot[], popularity: PopularityIndex, now: number): DemandSignals {
  const favs = favouriteSnapshots(snapshots);
  const favourites: Metric =
    product.favourites != null ? { value: product.favourites, provenance: "observed" } : unavailable("Source did not provide favourites.");

  const gained2h = favouritesGained(product, snapshots, 2);
  const gained24h = favouritesGained(product, snapshots, 24);
  let growth24h: Metric = unavailable("Requires a verified 24h favourite gain and a non-zero starting count.");
  if (gained24h.value != null && product.favourites != null) {
    const base = product.favourites - gained24h.value;
    if (base > 0) growth24h = { value: gained24h.value / base, provenance: "derived", note: `From ${base} to ${product.favourites} favourites.` };
  }

  // Observed velocity: slope over the observations from the last 7 days.
  let velocity: Metric = unavailable("Needs at least two observations at least 1 hour apart.");
  const recent = favs.filter((s) => s.at >= now - 7 * DAY);
  if (recent.length >= 2) {
    const first = recent[0];
    const last = recent[recent.length - 1];
    const spanDays = (last.at - first.at) / DAY;
    if (spanDays >= 1 / 24) {
      velocity = {
        value: round(Math.max(0, last.fav - first.fav) / spanDays, 2),
        provenance: "derived",
        note: `${last.fav - first.fav} favourites over ${round(spanDays * 24, 1)}h of tracking.`,
      };
    }
  }

  let perDay: Metric = unavailable("Listing date unknown.");
  if (product.listedAt != null && product.favourites != null) {
    const ref = favs.length ? favs[favs.length - 1].at : product.lastSeenAt;
    const ageDays = Math.max(1 / 24, (ref - product.listedAt) / DAY);
    perDay = { value: round(product.favourites / ageDays, 2), provenance: "derived", note: `Average since listing (${round(ageDays, 1)} days).` };
  }

  const views: Metric = product.views != null ? { value: product.views, provenance: "observed" } : unavailable("Source did not provide views.");

  const b = product.brandKey ? popularity.brand.get(product.brandKey) : undefined;
  const c = product.categoryKey ? popularity.category.get(product.categoryKey) : undefined;
  const brandPopularity: Metric = b
    ? { value: round(b.ratio, 2), provenance: "derived", note: `Median favourites of ${b.n} ${product.brand} listings vs. all listings in your data.` }
    : unavailable("Needs ≥3 listings of this brand and ≥10 overall with favourite counts.");
  const categoryPopularity: Metric = c
    ? { value: round(c.ratio, 2), provenance: "derived", note: `Median favourites of ${c.n} listings in this category vs. all listings.` }
    : unavailable("Needs ≥3 listings in this category and ≥10 overall with favourite counts.");

  return {
    favourites,
    favouritesGained2h: gained2h,
    favouritesGained24h: gained24h,
    favouriteGrowthPct24h: growth24h,
    favouriteVelocityPerDay: velocity,
    favouritesPerDaySinceListing: perDay,
    views,
    brandPopularity,
    categoryPopularity,
  };
}

/** Listing completeness, 0–100, from observed fields only. */
export function listingQuality(p: Product): number {
  let s = Math.min(p.images.length, 5) * 8; // up to 40
  if ((p.description?.trim().length ?? 0) >= 30) s += 20;
  if (p.brand) s += 10;
  if (p.size) s += 10;
  if (p.condition !== "unknown") s += 10;
  if (p.category) s += 10;
  return s;
}
