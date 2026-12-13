import type { AppNotification, Product, ProductAnalysis, ProductSnapshot, RuleMatch, ScoreHistoryPoint } from "@/types";
import { db as defaultDb, getSettings, type ScoutDatabase } from "@/database/db";
import { analyzeAll } from "@/services/analysis/engine";
import { detectNotifications, MAX_NOTIFICATIONS_PER_RUN } from "@/services/notifications/detect";
import { configureFormatting } from "@/utils/format";

const HOUR = 3_600_000;

export interface AnalysisSummary {
  productsAnalysed: number;
  newMatches: number;
  notifications: number;
  durationMs: number;
}

/**
 * Loads everything, runs the pure analysis engine, and persists results:
 * analyses, score history, market supply snapshots, rule matches, notifications.
 */
export async function runAnalysis(database: ScoutDatabase = defaultDb, now = Date.now()): Promise<AnalysisSummary> {
  const started = performance.now();
  const settings = await getSettings(database);
  configureFormatting(settings.general.locale, settings.general.currency);
  const [products, snapshots, saved, profiles, rules, prevList, matchRows] = await Promise.all([
    database.products.toArray(),
    database.snapshots.toArray(),
    database.saved.toArray(),
    database.profiles.toArray(),
    database.rules.toArray(),
    database.analyses.toArray(),
    database.ruleMatches.toArray(),
  ]);

  const snapshotsByProduct = new Map<string, ProductSnapshot[]>();
  for (const s of snapshots) {
    const list = snapshotsByProduct.get(s.productId);
    if (list) list.push(s);
    else snapshotsByProduct.set(s.productId, [s]);
  }
  // Search profiles and custom rules were removed from the app: listings stored before are
  // no longer matched, flagged or excluded by them. Filtering happens on the Find deals page.
  void profiles;
  void rules;
  const { analyses, context } = analyzeAll({ products, snapshotsByProduct, saved, profiles: [], rules: [], settings, now });
  const prev = new Map(prevList.map((a) => [a.productId, a]));
  const productMap = new Map<string, Product>(products.map((p) => [p.id, p]));

  // Rule matches: remember first match time so notifications fire once.
  const existingMatches = new Map(matchRows.map((m) => [`${m.ruleId}|${m.productId}`, m]));
  const newRuleMatches: Array<[string, string]> = [];
  const matchUpserts: RuleMatch[] = [];
  for (const a of analyses) {
    for (const ruleId of a.matchedRuleIds) {
      const key = `${ruleId}|${a.productId}`;
      const existing = existingMatches.get(key);
      if (!existing) newRuleMatches.push([ruleId, a.productId]);
      matchUpserts.push({ ruleId, productId: a.productId, firstMatchedAt: existing?.firstMatchedAt ?? now, lastMatchedAt: now });
    }
  }

  // Score history: write a point when something meaningful changed, or every 6h.
  const history: ScoreHistoryPoint[] = [];
  for (const a of analyses) {
    const p = prev.get(a.productId);
    const changed =
      !p ||
      Math.abs((a.opportunity.value ?? -1) - (p.opportunity.value ?? -1)) >= 0.5 ||
      Math.abs((a.profit.netProfit ?? -1e9) - (p.profit.netProfit ?? -1e9)) >= 0.01 ||
      now - (p.historyRecordedAt ?? 0) >= 6 * HOUR;
    if (changed) {
      a.historyRecordedAt = now;
      history.push({
        productId: a.productId,
        at: now,
        opportunity: a.opportunity.value,
        sellingLikelihood: a.scores.sellingLikelihood.value,
        demand: a.scores.demand.value,
        netProfit: a.profit.netProfit,
      });
    } else a.historyRecordedAt = p?.historyRecordedAt;
  }

  let notifications = detectNotifications({
    prev,
    next: analyses,
    products: productMap,
    saved: context.saved,
    rules: new Map(rules.map((r) => [r.id, r])),
    newRuleMatches,
    settings,
    now,
  });
  if (notifications.length > MAX_NOTIFICATIONS_PER_RUN) {
    const extra = notifications.length - MAX_NOTIFICATIONS_PER_RUN;
    notifications = notifications.slice(0, MAX_NOTIFICATIONS_PER_RUN);
    notifications.push({
      dedupeKey: `overflow:${now}`,
      type: "score_threshold",
      title: `${extra} more alerts`,
      body: "Many alerts were triggered at once (often after a large import). See the scanner for the full ranked list.",
      createdAt: now,
      read: 0,
    });
  }

  const lastMarket = await database.marketSnapshots.orderBy("at").last();
  const recordMarket = !lastMarket || now - lastMarket.at >= HOUR;

  const currentIds = new Set(products.map((p) => p.id));
  const stale = prevList.filter((a) => !currentIds.has(a.productId)).map((a) => a.productId);
  let created = 0;

  await database.transaction(
    "rw",
    [database.analyses, database.scoreHistory, database.ruleMatches, database.notifications, database.marketSnapshots, database.saved],
    async () => {
      await database.analyses.bulkPut(analyses);
      if (stale.length) await database.analyses.bulkDelete(stale);
      if (history.length) await database.scoreHistory.bulkAdd(history);
      if (matchUpserts.length) await database.ruleMatches.bulkPut(matchUpserts);
      for (const n of notifications) {
        const exists = await database.notifications.where("dedupeKey").equals(n.dedupeKey).count();
        if (!exists) {
          await database.notifications.add(n as AppNotification);
          created++;
        }
      }
      if (recordMarket) {
        const rows = context.market
          .groupKeys()
          .map((key) => context.market.groupStats(key, context.marketOptions))
          .filter((s): s is NonNullable<typeof s> => s != null && s.activeCount + s.soldCount >= 2)
          .map((s) => ({ groupKey: s.groupKey, at: now, activeCount: s.activeCount, median: s.median, sellerCount: s.sellerCount }));
        if (rows.length) await database.marketSnapshots.bulkAdd(rows);
      }
      // A verified sold/unavailable status moves watched items to "Unavailable".
      for (const s of saved) {
        const p = productMap.get(s.productId);
        if (p && p.statusReported && (p.status === "sold" || p.status === "unavailable") && (s.status === "new" || s.status === "watching")) {
          await database.saved.update(s.productId, { status: "unavailable", updatedAt: now });
        }
      }
    },
  );

  return {
    productsAnalysed: analyses.length,
    newMatches: newRuleMatches.length,
    notifications: created,
    durationMs: Math.round(performance.now() - started),
  };
}

export function isActionable(a: ProductAnalysis): boolean {
  return !a.excluded;
}
