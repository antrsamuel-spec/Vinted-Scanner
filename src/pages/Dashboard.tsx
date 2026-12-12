import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Activity, ArrowRight, Bookmark, Database, Eye, Flame, Package, PackageX, Percent, Sparkles, Target, TrendingUp, Upload, Wallet } from "lucide-react";
import { db } from "@/database/db";
import { useRows } from "@/hooks/useProducts";
import { useSettings } from "@/hooks/useSettings";
import { sortRows } from "@/services/ranking/sort";
import { mean } from "@/utils/stats";
import { formatAgo, formatMoney, formatNumber, formatPct } from "@/utils/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { Spinner } from "@/components/ui/misc";
import { StatCard, PageHeader } from "@/components/dashboard/StatCard";
import { ProductCard } from "@/components/products/ProductCard";
import { Money, ScoreRing } from "@/components/products/score";
import { ProductImage } from "@/components/products/bits";
import { axisProps, BAR_RADIUS, C, ChartTooltip, gridProps } from "@/components/charts/kit";

export function Dashboard() {
  const { rows, loading } = useRows();
  const { settings } = useSettings();
  const scanLog = useLiveQuery(() => db.scanLog.orderBy("at").reverse().limit(6).toArray(), [], []);
  const savedCount = useLiveQuery(() => db.saved.count(), [], 0);

  const stats = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const actionable = rows.filter((r) => !r.analysis.excluded);
    const nets = actionable.map((r) => r.analysis.profit.netProfit).filter((v): v is number => v != null);
    const margins = actionable.map((r) => r.analysis.profit.margin).filter((v): v is number => v != null);
    const buckets = Array.from({ length: 10 }, (_, i) => ({ range: `${i * 10}–${i * 10 + 9}`, from: i * 10, count: 0 }));
    for (const r of actionable) {
      const v = r.analysis.opportunity.value;
      if (v != null) buckets[Math.min(9, Math.floor(v / 10))].count++;
    }
    return {
      total: rows.length,
      newToday: rows.filter((r) => r.product.firstSeenAt >= startOfDay.getTime()).length,
      matching: rows.filter((r) => r.analysis.matchedRuleIds.length > 0 || r.analysis.matchedProfileIds.length > 0).length,
      ruleMatches: rows.filter((r) => r.analysis.matchedRuleIds.length > 0).length,
      highPotential: actionable.filter((r) => r.analysis.tier === "top" || r.analysis.tier === "strong").length,
      avgNet: mean(nets),
      netSample: nets.length,
      avgMargin: mean(margins),
      tracked: rows.filter((r) => r.product.status === "active" || r.product.status === "reserved").length,
      multiObs: rows.filter((r) => r.product.observationCount >= 2).length,
      gone: rows.filter((r) => r.product.statusReported && (r.product.status === "sold" || r.product.status === "unavailable")).length,
      top: sortRows(actionable, "opportunity").slice(0, 9),
      flagged: sortRows(
        actionable.filter((r) => r.analysis.highPriority || r.analysis.flagged),
        "opportunity",
      ).slice(0, 6),
      buckets,
      actionable: actionable.length,
    };
  }, [rows]);

  if (loading)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );

  if (rows.length === 0) {
    return (
      <>
        <PageHeader title="Overview" description="Your best resale opportunities, ranked automatically." />
        <EmptyState
          icon={Database}
          title="No listing data yet"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild>
                <Link to="/data">
                  <Upload /> Import listings
                </Link>
              </Button>
              <Button asChild variant="secondary">
                <Link to="/data#demo">Explore with demo data</Link>
              </Button>
            </div>
          }
        >
          Vinted Scout analyses listing data you import (JSON or CSV) or receive from an authorized feed. It never invents marketplace data. Import a file to
          start ranking opportunities, or load the clearly labelled synthetic demo dataset to explore the app.
        </EmptyState>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Overview"
        description="The highest-ranked opportunities across all your data, combining profit, selling likelihood, demand, competition and freshness."
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link to="/scanner">
              Full ranking <ArrowRight />
            </Link>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <StatCard label="Discovered" value={formatNumber(stats.total)} sub={`${stats.actionable} actionable`} icon={Package} />
        <StatCard label="New today" value={formatNumber(stats.newToday)} sub="first seen today" icon={Sparkles} />
        <StatCard label="Matching" value={formatNumber(stats.matching)} sub={`${stats.ruleMatches} by custom rules`} icon={Target} hint="Products matching at least one active profile or custom rule." />
        <StatCard label="High potential" value={formatNumber(stats.highPotential)} sub="score ≥ 65" icon={TrendingUp} tone="positive" />
        <StatCard
          label="Avg. net profit"
          value={formatMoney(stats.avgNet)}
          sub={`estimate · ${stats.netSample} with resale est.`}
          icon={Wallet}
          tone={stats.avgNet != null ? (stats.avgNet >= 0 ? "positive" : "negative") : undefined}
          hint="Mean estimated net profit across actionable products that have a resale estimate. Estimates, not realized sales."
        />
        <StatCard label="Avg. margin" value={formatPct(stats.avgMargin)} sub="estimated" icon={Percent} />
        <StatCard label="Tracked" value={formatNumber(stats.tracked)} sub={`${stats.multiObs} with history · ${savedCount} saved`} icon={Eye} hint="Active listings being analysed. 'With history' = observed at least twice." />
        <StatCard label="Sold / gone" value={formatNumber(stats.gone)} sub="verified by source" icon={PackageX} hint="Only counts listings whose source explicitly reported sold or unavailable." />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Top opportunities</h3>
            <span className="hidden text-xs text-muted-foreground sm:inline">Ranked by opportunity score · ties by net profit, selling likelihood, demand</span>
          </div>
          {stats.top.length === 0 ? (
            <EmptyState icon={Target} title="No actionable products">
              All products are excluded (sold, duplicates or ignored). Adjust visibility in Settings → Ranking.
            </EmptyState>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {stats.top.map((r, i) => (
                <ProductCard key={r.product.id} row={r} rank={i + 1} />
              ))}
            </div>
          )}
        </section>

        <aside className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Flame className="size-4 text-warning" /> Rule-flagged
              </CardTitle>
              <CardDescription>Products your custom rules marked as high priority or added to opportunities.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-1">
              {stats.flagged.length === 0 ? (
                <p className="py-3 text-xs text-muted-foreground">
                  No matches. <Link to="/rules" className="text-primary hover:underline">Create a rule</Link> to flag listings automatically.
                </p>
              ) : (
                stats.flagged.map((r) => (
                  <Link key={r.product.id} to={`/products/${encodeURIComponent(r.product.id)}`} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent/60">
                    <ProductImage product={r.product} className="size-8 shrink-0 rounded" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">{r.product.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        <Money value={r.product.price} /> · net <Money value={r.analysis.profit.netProfit} signed />
                      </p>
                    </div>
                    <ScoreRing value={r.analysis.opportunity.value} size={30} />
                  </Link>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Opportunity distribution</CardTitle>
              <CardDescription>Actionable products per score band.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-40">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.buckets} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="from" {...axisProps} interval={1} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <RTooltip cursor={{ fill: "var(--accent)" }} content={<ChartTooltip labelFormat={(l) => `Score ${l}–${Number(l) + 9}`} />} />
                    <Bar dataKey="count" name="Products" radius={BAR_RADIUS} maxBarSize={22}>
                      {stats.buckets.map((b) => (
                        <Cell key={b.from} fill={b.from >= settings.notifications.scoreThreshold - 5 ? C.good : C.s1} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">Green bands are at or near your alert threshold ({settings.notifications.scoreThreshold}).</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="size-4 text-muted-foreground" /> Recent scans
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {scanLog.length === 0 && <p className="text-xs text-muted-foreground">No scans yet.</p>}
              {scanLog.map((s) => (
                <div key={s.id} className="flex items-center justify-between text-xs">
                  <span className="text-muted-foreground">
                    {formatAgo(s.at)} · <span className="capitalize">{s.trigger}</span>
                  </span>
                  <span className="tabular">
                    {s.error ? <span className="text-warning">error</span> : `${s.productsAnalysed} analysed${s.fetched ? ` · ${s.fetched} fetched` : ""}`}
                  </span>
                </div>
              ))}
              <Link to="/saved" className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline">
                <Bookmark className="size-3" /> {savedCount} saved products
              </Link>
            </CardContent>
          </Card>
        </aside>
      </div>
    </>
  );
}
