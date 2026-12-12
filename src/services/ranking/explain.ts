import type { Product, ProductAnalysis, ProfitSettings } from "@/types";
import { formatHours, formatMoney, formatNumber, formatPct } from "@/utils/format";

type Draft = Omit<ProductAnalysis, "reasons" | "warnings">;

/**
 * Builds human-readable reasons strictly from metrics that are available.
 * Nothing is mentioned unless the underlying value was observed or derived.
 */
export function explain(p: Product, a: Draft, s: ProfitSettings, horizonDays: number): { reasons: string[]; warnings: string[] } {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const m = a.market;
  const d = a.demandSignals;

  if (a.discountVsMarket.value != null && a.resale.basis === "similar-titles" && a.resale.similarMedian != null) {
    const disc = a.discountVsMarket.value;
    if (disc >= 0.1) reasons.push(`Priced ${formatPct(disc)} below the median of ${a.resale.sampleSize} listings with a similar title (${formatMoney(a.resale.similarMedian)}).`);
    else if (disc <= -0.15) warnings.push(`Priced ${formatPct(-disc)} above the median of similar-title listings (${formatMoney(a.resale.similarMedian)}).`);
  } else if (a.discountVsMarket.value != null && m?.median != null) {
    const disc = a.discountVsMarket.value;
    if (disc >= 0.1) {
      reasons.push(`Priced ${formatPct(disc)} below the median of ${m.activeCount} comparable listings (${formatMoney(m.median)}, ${m.levelLabel}).`);
    } else if (disc <= -0.15) {
      warnings.push(`Priced ${formatPct(-disc)} above the comparable median (${formatMoney(m.median)}).`);
    }
  }

  if (a.profit.netProfit != null) {
    const resaleWord =
      a.resale.basis === "similar-titles"
        ? `median of ${a.resale.sampleSize} similar listings + ${Math.round((s.similarMarkup ?? 0.1) * 100)}%`
        : a.resale.basis === "active-asking"
          ? "estimated from asking prices"
          : a.resale.basis === "user-override"
            ? "your estimate"
            : "estimated from sales";
    if (a.profit.netProfit >= s.minProfit) {
      reasons.push(
        `Estimated net profit ${formatMoney(a.profit.netProfit)} (${formatPct(a.profit.margin)} margin, ${formatPct(a.profit.roi)} ROI) on a resale price of ${formatMoney(a.profit.resalePrice)} (${resaleWord}).`,
      );
    } else if (a.profit.netProfit > 0) {
      warnings.push(`Estimated net profit ${formatMoney(a.profit.netProfit)} is below your ${formatMoney(s.minProfit)} minimum.`);
    } else {
      warnings.push(`Estimated net profit is ${formatMoney(a.profit.netProfit)}: not profitable at this price.`);
    }
  } else {
    warnings.push(a.resale.note);
  }

  if (d.favouritesGained24h.value != null && d.favouritesGained24h.value > 0) {
    reasons.push(`Gained ${d.favouritesGained24h.value} favourites in the last 24 hours (verified from observations).`);
  } else if (d.favouriteVelocityPerDay.value != null && d.favouriteVelocityPerDay.value >= 1) {
    reasons.push(`Gaining about ${formatNumber(d.favouriteVelocityPerDay.value, 1)} favourites per day while tracked. ${d.favouriteVelocityPerDay.note ?? ""}`.trim());
  } else if (d.favouritesPerDaySinceListing.value != null && d.favouritesPerDaySinceListing.value >= 2) {
    reasons.push(`Averaging ${formatNumber(d.favouritesPerDaySinceListing.value, 1)} favourites per day since it was listed.`);
  }
  if (d.favourites.value != null && d.favourites.value >= 15) reasons.push(`${d.favourites.value} favourites.`);

  if (m?.sellThrough != null && m.sellThrough >= 0.3) {
    reasons.push(`${formatPct(m.sellThrough)} of ${m.sellThroughSample} tracked comparables were reported sold within ${horizonDays} days.`);
  }
  if (d.brandPopularity.value != null && d.brandPopularity.value >= 1.5) {
    reasons.push(`${p.brand} listings attract ${formatNumber(d.brandPopularity.value, 1)}× the median favourites in your data.`);
  }
  if (m && m.activeCount <= 8) reasons.push(`Low competition: only ${m.activeCount} comparable listings active in your data.`);
  if (a.priceDropPct.value != null && a.priceDropPct.value >= 0.1) reasons.push(`Price reduced by ${formatPct(a.priceDropPct.value)}.`);
  if (a.listingAgeHours.value != null && a.listingAgeHours.value <= 24) reasons.push(`Fresh listing: posted ${formatHours(a.listingAgeHours.value)} ago.`);

  if (a.resale.basis === "active-asking") warnings.push("Resale value is based on asking prices of active listings, not completed sales.");
  if (a.resale.basis === "similar-titles") warnings.push("Resale value is based on what similar listings are asking (plus your markup), not completed sales.");
  if (a.opportunity.confidence < 0.5) warnings.push(`Low confidence (${formatPct(a.opportunity.confidence)}): much of the evidence is missing.`);
  if (a.listingAgeHours.value == null) warnings.push("Listing date unknown: freshness is based on when it was first seen.");
  if (a.scores.sellingLikelihood.value != null && a.scores.sellingLikelihood.value < 35) warnings.push("Weak selling likelihood.");
  if (p.duplicateOf) warnings.push("Looks like a re-post of another tracked listing.");
  if (!p.statusReported) warnings.push("The source did not report whether this listing is still available.");
  if (p.status !== "active") warnings.push(`Listing status: ${p.status}.`);
  return { reasons, warnings };
}

/** One paragraph for the "Why this product is an opportunity" section. */
export function summaryParagraph(a: ProductAnalysis): string {
  if (a.reasons.length === 0) return "There is not enough observed data to make a positive case for this listing yet.";
  return a.reasons.join(" ");
}
