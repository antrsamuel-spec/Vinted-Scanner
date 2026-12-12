import type { NormalizedListing } from "@/types";
import { hashString } from "@/utils/id";
import { normalizeKey } from "@/utils/text";

/**
 * Content fingerprint used to spot the same item under different ids
 * (e.g. a deleted and re-posted listing). Price is deliberately excluded
 * so that price changes do not change the fingerprint.
 */
export function fingerprintOf(l: Pick<NormalizedListing, "title" | "brand" | "size" | "sellerId" | "images" | "platform">): string {
  const firstImage = (l.images[0] ?? "").replace(/[?#].*$/, "");
  const parts = [l.platform, normalizeKey(l.title) ?? "", normalizeKey(l.brand) ?? "", normalizeKey(l.size) ?? "", l.sellerId ?? "", firstImage];
  return hashString(parts.join("|"));
}

/** Stable product id: platform + external id when available, else the fingerprint. */
export function productIdOf(l: NormalizedListing): string {
  if (l.externalId) return `${l.platform}:${l.externalId}`;
  return `fp:${fingerprintOf(l)}`;
}
