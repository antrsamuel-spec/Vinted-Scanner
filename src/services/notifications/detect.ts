import type { AppNotification, AppSettings, CustomRule, Product, ProductAnalysis, SavedProduct } from "@/types";
import { formatMoney, formatNumber, formatPct } from "@/utils/format";

export interface DetectInput {
  prev: Map<string, ProductAnalysis>;
  next: ProductAnalysis[];
  products: Map<string, Product>;
  saved: Map<string, SavedProduct>;
  rules: Map<string, CustomRule>;
  /** [ruleId, productId] pairs matched for the first time in this run. */
  newRuleMatches: Array<[string, string]>;
  settings: AppSettings;
  now: number;
}

export const MAX_NOTIFICATIONS_PER_RUN = 25;

const day = (ts: number) => Math.floor(ts / 86_400_000);

/** Pure: compares previous and new analyses and returns notifications to create. */
export function detectNotifications(i: DetectInput): AppNotification[] {
  const n = i.settings.notifications;
  const out: AppNotification[] = [];
  const add = (x: Omit<AppNotification, "createdAt" | "read">) => out.push({ ...x, createdAt: i.now, read: 0 });

  if (n.enabled.rule_match) {
    for (const [ruleId, productId] of i.newRuleMatches) {
      const rule = i.rules.get(ruleId);
      const p = i.products.get(productId);
      if (!rule?.actions.notify || !p) continue;
      add({
        dedupeKey: `rule:${ruleId}:${productId}`,
        type: "rule_match",
        productId,
        title: `${rule.actions.markHighPriority ? "High-priority match" : "Rule match"}: ${rule.name}`,
        body: `${p.title} · ${formatMoney(p.price)}`,
      });
    }
  }

  for (const a of i.next) {
    const p = i.products.get(a.productId);
    if (!p) continue;
    const prev = i.prev.get(a.productId);
    const saved = i.saved.get(a.productId);
    const score = a.opportunity.value;

    if (n.enabled.score_threshold && !a.excluded && score != null && score >= n.scoreThreshold) {
      const prevScore = prev?.opportunity.value ?? null;
      if (prevScore == null || prevScore < n.scoreThreshold) {
        add({
          dedupeKey: `score:${p.id}:${day(i.now)}`,
          type: "score_threshold",
          productId: p.id,
          title: `Opportunity score ${Math.round(score)}`,
          body: `${p.title}: est. net profit ${formatMoney(a.profit.netProfit)}, selling likelihood ${Math.round(a.scores.sellingLikelihood.value ?? 0)}.`,
        });
      }
    }

    if (n.enabled.price_drop && prev && p.price < prev.profit.purchasePrice) {
      const drop = 1 - p.price / prev.profit.purchasePrice;
      if (drop >= n.priceDropPct) {
        add({
          dedupeKey: `price:${p.id}:${p.price}`,
          type: "price_drop",
          productId: p.id,
          title: `Price dropped ${formatPct(drop)}`,
          body: `${p.title}: ${formatMoney(prev.profit.purchasePrice)} → ${formatMoney(p.price)}`,
        });
      }
    }

    if (n.enabled.engagement_spike && !a.excluded) {
      const v = a.demandSignals.favouriteVelocityPerDay.value ?? a.demandSignals.favouritesGained24h.value;
      if (v != null && v >= n.engagementPerDay) {
        add({
          dedupeKey: `spike:${p.id}:${day(i.now)}`,
          type: "engagement_spike",
          productId: p.id,
          title: "Unusual engagement growth",
          body: `${p.title}: about ${formatNumber(v, 1)} new favourites per day (observed).`,
        });
      }
    }

    if (n.enabled.saved_change && saved && saved.status !== "ignored" && saved.status !== "sold" && prev) {
      const prevScore = prev.opportunity.value;
      if (score != null && prevScore != null && Math.abs(score - prevScore) >= n.savedScoreDelta) {
        add({
          dedupeKey: `saved:${p.id}:${Math.round(score)}:${i.now}`,
          type: "saved_change",
          productId: p.id,
          title: `Saved product score ${score > prevScore ? "rose" : "fell"} to ${Math.round(score)}`,
          body: `${p.title} (was ${Math.round(prevScore)}).`,
        });
      }
    }

    if (n.enabled.unavailable && p.statusReported && (p.status === "sold" || p.status === "unavailable")) {
      const relevant = saved != null || (prev?.opportunity.value ?? 0) >= n.scoreThreshold;
      if (relevant) {
        add({
          dedupeKey: `status:${p.id}:${p.status}`,
          type: "unavailable",
          productId: p.id,
          title: p.status === "sold" ? "Listing reported sold" : "Listing no longer available",
          body: p.title,
        });
      }
    }
  }
  return out;
}
