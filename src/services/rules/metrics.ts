import type { Metric, MetricType, Product, ProductAnalysis } from "@/types";
import { CONDITION_LABELS } from "@/types";

export interface MetricContext {
  product: Product;
  analysis: Pick<
    ProductAnalysis,
    "resale" | "profit" | "market" | "demandSignals" | "discountVsMarket" | "priceDropPct" | "listingAgeHours" | "hoursSinceFirstSeen" | "scores" | "opportunity" | "qualityScore"
  >;
  now: number;
}

export type MetricValue = number | string | boolean;

export interface MetricDef {
  key: string;
  label: string;
  group: MetricGroup;
  type: MetricType;
  description: string;
  /** For enum/text metrics: which product field supplies the option list. */
  optionsField?: keyof Product;
  get(ctx: MetricContext): Metric<MetricValue>;
}

export type MetricGroup = "Demand & engagement" | "Freshness" | "Pricing" | "Profitability" | "Competition" | "Scores" | "Product";

export const METRIC_GROUPS: MetricGroup[] = ["Demand & engagement", "Freshness", "Pricing", "Profitability", "Competition", "Scores", "Product"];

const NA = (note = "Not available"): Metric<MetricValue> => ({ value: null, provenance: "unavailable", note });
const obs = (v: MetricValue | null | undefined, note?: string): Metric<MetricValue> =>
  v == null || v === "" ? NA("Not provided by the source") : { value: v, provenance: "observed", note };
const der = (v: number | boolean | null | undefined, note?: string): Metric<MetricValue> =>
  v == null || (typeof v === "number" && !Number.isFinite(v)) ? NA(note) : { value: v, provenance: "derived", note };
const est = (v: number | null | undefined, note?: string): Metric<MetricValue> =>
  v == null || !Number.isFinite(v) ? NA(note) : { value: v, provenance: "estimated", note };
const score = (s: { value: number | null }): Metric<MetricValue> => est(s.value, "Model score");
const pass = (m: Metric): Metric<MetricValue> => m as Metric<MetricValue>;

const DAY = 86_400_000;

export const METRICS: MetricDef[] = [
  // Demand & engagement
  { key: "favourites", label: "Favourites", group: "Demand & engagement", type: "number", description: "Current favourite count.", get: (c) => pass(c.analysis.demandSignals.favourites) },
  {
    key: "favourites_gained_2h",
    label: "Favourites gained (2h)",
    group: "Demand & engagement",
    type: "number",
    description: "Verified only with an observation ~2h earlier, or if the listing is younger than 2h.",
    get: (c) => pass(c.analysis.demandSignals.favouritesGained2h),
  },
  {
    key: "favourites_gained_24h",
    label: "Favourites gained (24h)",
    group: "Demand & engagement",
    type: "number",
    description: "Verified only with an observation ~24h earlier, or if the listing is younger than 24h.",
    get: (c) => pass(c.analysis.demandSignals.favouritesGained24h),
  },
  { key: "favourite_growth_24h", label: "Favourite growth (24h)", group: "Demand & engagement", type: "percent", description: "Favourites gained in 24h ÷ count 24h ago.", get: (c) => pass(c.analysis.demandSignals.favouriteGrowthPct24h) },
  { key: "favourite_velocity", label: "Engagement velocity (fav/day, tracked)", group: "Demand & engagement", type: "number", description: "Favourites per day measured across your observations (last 7 days).", get: (c) => pass(c.analysis.demandSignals.favouriteVelocityPerDay) },
  { key: "favourites_per_day_listing", label: "Favourites per day since listed", group: "Demand & engagement", type: "number", description: "Average since the listing date (requires listing date).", get: (c) => pass(c.analysis.demandSignals.favouritesPerDaySinceListing) },
  {
    key: "favourites_per_price",
    label: "Favourites per currency unit",
    group: "Demand & engagement",
    type: "number",
    description: "Favourites ÷ price: interest relative to cost.",
    get: (c) => (c.product.favourites == null || c.product.price <= 0 ? NA() : der(c.product.favourites / c.product.price)),
  },
  { key: "views", label: "Views", group: "Demand & engagement", type: "number", description: "View count, if the source provides it.", get: (c) => pass(c.analysis.demandSignals.views) },
  { key: "brand_popularity", label: "Brand popularity (× average)", group: "Demand & engagement", type: "number", description: "Brand median favourites vs. overall, in your data.", get: (c) => pass(c.analysis.demandSignals.brandPopularity) },
  { key: "category_popularity", label: "Category popularity (× average)", group: "Demand & engagement", type: "number", description: "Category median favourites vs. overall, in your data.", get: (c) => pass(c.analysis.demandSignals.categoryPopularity) },

  // Freshness
  { key: "listing_age_hours", label: "Listing age", group: "Freshness", type: "hours", description: "Hours since the listing was created (requires listing date).", get: (c) => pass(c.analysis.listingAgeHours) },
  { key: "hours_since_first_seen", label: "Time since first discovered", group: "Freshness", type: "hours", description: "Hours since this app first observed the listing.", get: (c) => der(c.analysis.hoursSinceFirstSeen) },
  { key: "tracked_days", label: "Days tracked", group: "Freshness", type: "number", description: "Days between first and latest observation.", get: (c) => der((c.product.lastSeenAt - c.product.firstSeenAt) / DAY) },
  { key: "observation_count", label: "Number of observations", group: "Freshness", type: "number", description: "How many times the listing was observed.", get: (c) => der(c.product.observationCount) },

  // Pricing
  { key: "price", label: "Price", group: "Pricing", type: "currency", description: "Current listing price.", get: (c) => obs(c.product.price) },
  { key: "original_price", label: "Original price", group: "Pricing", type: "currency", description: "Original/retail price, if provided.", get: (c) => obs(c.product.originalPrice) },
  { key: "shipping_price", label: "Shipping price", group: "Pricing", type: "currency", description: "Buyer shipping, if provided.", get: (c) => obs(c.product.shippingPrice) },
  { key: "discount_vs_market", label: "Below market value by", group: "Pricing", type: "percent", description: "1 − price ÷ median comparable price.", get: (c) => pass(c.analysis.discountVsMarket) },
  { key: "price_drop", label: "Price reduced by", group: "Pricing", type: "percent", description: "Drop from original or first observed price.", get: (c) => pass(c.analysis.priceDropPct) },
  { key: "price_change_count", label: "Tracked price changes", group: "Pricing", type: "number", description: "Number of observed price changes.", get: (c) => der(c.product.priceChangeCount) },
  {
    key: "below_average_comparable",
    label: "Price below comparable average",
    group: "Pricing",
    type: "boolean",
    description: "Price is below the mean comparable price.",
    get: (c) => (c.analysis.market?.mean == null ? NA("No comparable market") : der(c.product.price < c.analysis.market.mean)),
  },
  {
    key: "below_median_comparable",
    label: "Price below comparable median",
    group: "Pricing",
    type: "boolean",
    description: "Price is below the median comparable price.",
    get: (c) => (c.analysis.market?.median == null ? NA("No comparable market") : der(c.product.price < c.analysis.market.median)),
  },

  // Profitability
  { key: "estimated_resale", label: "Estimated resale price", group: "Profitability", type: "currency", description: "Model estimate.", get: (c) => est(c.analysis.resale.value, c.analysis.resale.note) },
  { key: "net_profit", label: "Estimated net profit", group: "Profitability", type: "currency", description: "After fees and all configured costs.", get: (c) => est(c.analysis.profit.netProfit, "Requires a resale estimate") },
  { key: "gross_profit", label: "Estimated gross profit", group: "Profitability", type: "currency", description: "Resale − purchase cost.", get: (c) => est(c.analysis.profit.grossProfit, "Requires a resale estimate") },
  { key: "margin", label: "Profit margin", group: "Profitability", type: "percent", description: "Net profit ÷ resale price.", get: (c) => est(c.analysis.profit.margin, "Requires a resale estimate") },
  { key: "roi", label: "ROI", group: "Profitability", type: "percent", description: "Net profit ÷ total cost.", get: (c) => est(c.analysis.profit.roi, "Requires a resale estimate") },

  // Competition
  { key: "comparable_count", label: "Comparable listings", group: "Competition", type: "number", description: "Active comparable listings in your data.", get: (c) => (c.analysis.market ? der(c.analysis.market.activeCount) : NA("No comparable market")) },
  {
    key: "seller_count",
    label: "Competing sellers",
    group: "Competition",
    type: "number",
    description: "Distinct sellers among comparables.",
    get: (c) => (c.analysis.market && c.analysis.market.sellerCount > 0 ? der(c.analysis.market.sellerCount) : NA("Seller ids not available")),
  },
  {
    key: "favourites_per_comparable",
    label: "Favourites per comparable listing",
    group: "Competition",
    type: "number",
    description: "Demand vs. supply: total comparable favourites ÷ comparable listings.",
    get: (c) =>
      c.analysis.market?.totalFavourites == null || c.analysis.market.activeCount === 0
        ? NA("No favourite data for comparables")
        : der(c.analysis.market.totalFavourites / c.analysis.market.activeCount),
  },
  { key: "sell_through", label: "Comparable sell-through", group: "Competition", type: "percent", description: "Share of tracked comparables reported sold within the horizon.", get: (c) => der(c.analysis.market?.sellThrough, "Needs reported sold statuses") },

  // Scores
  { key: "opportunity_score", label: "Opportunity score", group: "Scores", type: "number", description: "Overall score 0–100.", get: (c) => score(c.analysis.opportunity) },
  { key: "selling_likelihood", label: "Selling likelihood", group: "Scores", type: "number", description: "Estimated selling-likelihood score 0–100 (not a probability).", get: (c) => score(c.analysis.scores.sellingLikelihood) },
  { key: "demand_score", label: "Demand score", group: "Scores", type: "number", description: "0–100.", get: (c) => score(c.analysis.scores.demand) },
  { key: "competition_score", label: "Low-competition score", group: "Scores", type: "number", description: "0–100; higher = less competition.", get: (c) => score(c.analysis.scores.competition) },
  { key: "profitability_score", label: "Profitability score", group: "Scores", type: "number", description: "0–100.", get: (c) => score(c.analysis.scores.profitability) },
  { key: "freshness_score", label: "Freshness score", group: "Scores", type: "number", description: "0–100.", get: (c) => score(c.analysis.scores.freshness) },
  { key: "confidence", label: "Confidence", group: "Scores", type: "percent", description: "Share of evidence available for the opportunity score.", get: (c) => der(c.analysis.opportunity.confidence) },
  { key: "quality_score", label: "Listing completeness", group: "Scores", type: "number", description: "Photos, description and attributes (0–100).", get: (c) => der(c.analysis.qualityScore) },

  // Product
  { key: "keywords", label: "Title or description", group: "Product", type: "text", description: "Searches the title and description.", get: (c) => obs([c.product.title, c.product.description].filter(Boolean).join(" \n ")) },
  { key: "title", label: "Title", group: "Product", type: "text", description: "Listing title.", get: (c) => obs(c.product.title) },
  { key: "brand", label: "Brand", group: "Product", type: "enum", optionsField: "brand", description: "", get: (c) => obs(c.product.brand) },
  { key: "category", label: "Category", group: "Product", type: "enum", optionsField: "category", description: "", get: (c) => obs(c.product.category) },
  { key: "subcategory", label: "Subcategory", group: "Product", type: "enum", optionsField: "subcategory", description: "", get: (c) => obs(c.product.subcategory) },
  { key: "size", label: "Size", group: "Product", type: "enum", optionsField: "size", description: "", get: (c) => obs(c.product.size) },
  {
    key: "condition",
    label: "Condition",
    group: "Product",
    type: "enum",
    optionsField: "condition",
    description: "",
    get: (c) => (c.product.condition === "unknown" ? NA("Condition unknown") : obs(CONDITION_LABELS[c.product.condition])),
  },
  { key: "colour", label: "Colour", group: "Product", type: "enum", optionsField: "colour", description: "", get: (c) => obs(c.product.colour) },
  { key: "material", label: "Material", group: "Product", type: "enum", optionsField: "material", description: "", get: (c) => obs(c.product.material) },
  { key: "gender", label: "Gender / department", group: "Product", type: "enum", optionsField: "gender", description: "", get: (c) => obs(c.product.gender) },
  { key: "location", label: "Location", group: "Product", type: "enum", optionsField: "location", description: "", get: (c) => obs(c.product.location) },
  { key: "status", label: "Listing status", group: "Product", type: "enum", optionsField: "status", description: "", get: (c) => (c.product.statusReported ? obs(c.product.status) : NA("Status not reported by source")) },
  { key: "image_count", label: "Number of photos", group: "Product", type: "number", description: "", get: (c) => obs(c.product.images.length) },
];

export const METRIC_MAP = new Map(METRICS.map((m) => [m.key, m]));

export function getMetric(key: string): MetricDef | undefined {
  return METRIC_MAP.get(key);
}
