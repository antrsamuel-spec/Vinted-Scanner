/**
 * Normalized product model. Every provider (import, feed, future API) must
 * produce `NormalizedListing` records; everything downstream (database,
 * analysis, UI) works only with these types.
 *
 * Convention: a field that the source did not provide is `undefined` (or
 * `null` for numeric engagement metrics). It is NEVER replaced by 0.
 */

export type ProductCondition =
  | "new_with_tags"
  | "new_without_tags"
  | "very_good"
  | "good"
  | "satisfactory"
  | "unknown";

export const CONDITION_LABELS: Record<ProductCondition, string> = {
  new_with_tags: "New with tags",
  new_without_tags: "New without tags",
  very_good: "Very good",
  good: "Good",
  satisfactory: "Satisfactory",
  unknown: "Unknown",
};

/** Marketplace status as reported by the source. */
export type ListingStatus = "active" | "reserved" | "sold" | "unavailable";

/** Where a record came from. `demo` is synthetic and is always labelled. */
/** `extension` = captured by the Vinted Scout browser extension from pages the user opened. */
export type DataSourceKind = "import-json" | "import-csv" | "feed" | "demo" | "manual" | "extension";

/** A listing as produced by a provider after validation + normalization. */
export interface NormalizedListing {
  /** Platform the listing lives on, e.g. "vinted". */
  platform: string;
  /** The platform's own item id when known. */
  externalId?: string;
  url?: string;
  title: string;
  description?: string;
  brand?: string;
  category?: string;
  subcategory?: string;
  gender?: string;
  size?: string;
  condition: ProductCondition;
  colour?: string;
  material?: string;
  location?: string;
  country?: string;
  price: number;
  currency: string;
  originalPrice?: number;
  /** Shipping the buyer pays, when the source exposes it. */
  shippingPrice?: number;
  favourites: number | null;
  views: number | null;
  images: string[];
  sellerId?: string;
  sellerName?: string;
  /** When the listing was created on the platform (epoch ms), if known. */
  listedAt?: number;
  status: ListingStatus;
  /** True if the source explicitly reported the status (not inferred). */
  statusReported: boolean;
  /** When this observation was made (epoch ms). */
  observedAt: number;
  source: DataSourceKind;
  sourceLabel?: string;
}

/** Product record persisted in IndexedDB. */
export interface Product {
  /** Stable id: `${platform}:${externalId}` or `fp:${fingerprint}`. */
  id: string;
  platform: string;
  externalId?: string;
  fingerprint: string;
  /** If this record looks like a re-post of another listing. */
  duplicateOf?: string;
  url?: string;
  title: string;
  description?: string;
  brand?: string;
  brandKey?: string;
  category?: string;
  categoryKey?: string;
  subcategory?: string;
  gender?: string;
  size?: string;
  condition: ProductCondition;
  colour?: string;
  material?: string;
  location?: string;
  country?: string;
  price: number;
  currency: string;
  originalPrice?: number;
  shippingPrice?: number;
  favourites: number | null;
  views: number | null;
  images: string[];
  sellerId?: string;
  sellerName?: string;
  listedAt?: number;
  status: ListingStatus;
  statusReported: boolean;
  /** When the status last changed, if it has. */
  statusChangedAt?: number;
  firstSeenAt: number;
  lastSeenAt: number;
  observationCount: number;
  source: DataSourceKind;
  sourceLabel?: string;
  /** Price at first observation, used for drop calculations. */
  firstObservedPrice: number;
  priceChangeCount: number;
}

/** One observation of a product at a point in time. */
export interface ProductSnapshot {
  id?: number;
  productId: string;
  observedAt: number;
  price: number;
  favourites: number | null;
  views: number | null;
  status: ListingStatus;
  source: DataSourceKind;
}

export type SavedStatus = "new" | "watching" | "purchased" | "sold" | "ignored" | "unavailable";

export const SAVED_STATUS_LABELS: Record<SavedStatus, string> = {
  new: "New opportunity",
  watching: "Watching",
  purchased: "Purchased",
  sold: "Sold",
  ignored: "Ignored",
  unavailable: "Unavailable",
};

export interface SavedProduct {
  productId: string;
  status: SavedStatus;
  watchlistIds: string[];
  notes: string;
  savedAt: number;
  updatedAt: number;
  /** User override of the resale estimate (counts as user-provided, not verified). */
  resaleOverride?: number;
  actualPurchasePrice?: number;
  purchasedAt?: number;
  /** Extra costs actually incurred (repairs, cleaning, shipping...). */
  actualExtraCosts?: number;
  actualSalePrice?: number;
  soldAt?: number;
  /** Fees actually paid on the sale. */
  actualSaleFees?: number;
}

export interface Watchlist {
  id: string;
  name: string;
  colour: string;
  createdAt: number;
}
