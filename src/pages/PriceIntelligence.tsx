import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { Scale, TrendingDown } from "lucide-react";
import { db } from "@/database/db";
import { useRows } from "@/hooks/useProducts";
import { useSettings } from "@/hooks/useSettings";
import { MarketIndex } from "@/services/market-analysis/comparables";
import { CONDITION_LABELS, type MarketSnapshot } from "@/types";
import { formatDate, formatMoney, formatNumber, formatPct } from "@/utils/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader } from "@/components/dashboard/StatCard";
import { Money, ScoreRing } from "@/components/products/score";
import { ProductImage } from "@/components/products/bits";
import { axisProps, BAR_RADIUS, C, ChartEmpty, ChartTooltip, gridProps } from "@/components/charts/kit";

export default function PriceIntelligence() {
  const { rows } = useRows();
  const { settings } = useSettings();
  const [groupKey, setGroupKey] = useState<string | null>(null);

  const index = useMemo(() => {
    const products = rows.map((r) => r.product);
    const verified = rows.filter((r) => r.saved?.status === "sold" && r.saved.actualSalePrice != null).map((r) => ({ product: r.product, salePrice: r.saved!.actualSalePrice! }));
    return new MarketIndex(products, verified);
  }, [rows]);
  const opts = useMemo(() => ({ minComparables: settings.profit.minComparables, horizonDays: settings.ranking.sellingHorizonDays, now: Date.now() }), [settings]);

  const groups = useMemo(() => {
    return index
      .groupKeys()
      .map((k) => index.groupStats(k, opts))
      .filter((s): s is NonNullable<typeof s> => s != null && s.activeCount >= 3 && (s.level === 1 || s.level === 3))
      .sort((a, b) => b.activeCount - a.activeCount);
  }, [index, opts]);

  const selected = groups.find((g) => g.groupKey === groupKey) ?? groups[0];
  const supply = useLiveQuery(async (): Promise<MarketSnapshot[]> => (selected ? db.marketSnapshots.where("groupKey").equals(selected.groupKey).sortBy("at") : []), [selected?.groupKey], [] as MarketSnapshot[]);

  const members = useMemo(() => {
    if (!selected) return [];
    const ids = new Set(selected.comparableIds);
    return rows.filter((r) => ids.has(r.product.id)).sort((a, b) => a.product.price - b.product.price);
  }, [rows, selected]);

  const histogram = useMemo(() => {
    if (!selected || selected.min == null || selected.max == null) return [];
    const prices = members.map((m) => m.product.price);
    const lo = Math.floor(selected.min);
    const hi = Math.ceil(selected.max);
    const bins = Math.min(14, Math.max(4, Math.ceil(Math.sqrt(prices.length))));
    const width = Math.max(1, Math.ceil((hi - lo + 1) / bins));
    const out = Array.from({ length: bins }, (_, i) => ({ from: lo + i * width, to: lo + (i + 1) * width, count: 0 }));
    for (const p of prices) out[Math.min(bins - 1, Math.floor((p - lo) / width))].count++;
    return out.map((b) => ({ ...b, label: `${b.from}–${b.to}` }));
  }, [selected, members]);

  const discounts = useMemo(
    () =>
      rows
        .filter((r) => !r.analysis.excluded && r.analysis.discountVsMarket.value != null)
        .sort((a, b) => b.analysis.discountVsMarket.value! - a.analysis.discountVsMarket.value!)
        .slice(0, 12),
    [rows],
  );
  const drops = useMemo(
    () =>
      rows
        .filter((r) => r.product.priceChangeCount > 0 && r.product.price < r.product.firstObservedPrice && !r.analysis.excluded)
        .map((r) => ({ r, drop: 1 - r.product.price / r.product.firstObservedPrice }))
        .sort((a, b) => b.drop - a.drop)
        .slice(0, 12),
    [rows],
  );

  if (rows.length === 0)
    return (
      <>
        <PageHeader title="Price Intelligence" />
        <EmptyState icon={Scale} title="No price data yet">
          <Link to="/data" className="text-primary hover:underline">Import listings</Link> to see price distributions and discounts.
        </EmptyState>
      </>
    );

  return (
    <>
      <PageHeader
        title="Price Intelligence"
        description="Comparable-market pricing from your stored listings: distributions, supply over time, the biggest discounts and observed price cuts. Counts cover only the data on this device."
      />

      <Card className="mb-4">
        <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Comparable market explorer</CardTitle>
            <CardDescription>Brand + category groups and whole categories with at least 3 active listings.</CardDescription>
          </div>
          {groups.length > 0 && (
            <Select value={selected?.groupKey} onValueChange={setGroupKey}>
              <SelectTrigger className="w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-96">
                {[1, 3].map((level) => (
                  <SelectGroup key={level}>
                    <SelectLabel>{level === 1 ? "Brand & category" : "Category"}</SelectLabel>
                    {groups
                      .filter((g) => g.level === level)
                      .map((g) => (
                        <SelectItem key={g.groupKey} value={g.groupKey}>
                          {g.levelLabel} ({g.activeCount})
                        </SelectItem>
                      ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          )}
        </CardHeader>
        <CardContent>
          {!selected ? (
            <ChartEmpty>No comparable groups yet: listings need a category, and a group needs at least 3 active listings.</ChartEmpty>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {[
                    ["Active", formatNumber(selected.activeCount)],
                    ["Median", formatMoney(selected.median, { digits: 0 })],
                    ["Mean", formatMoney(selected.mean, { digits: 0 })],
                    ["P25–P75", `${formatMoney(selected.p25, { digits: 0 })}–${formatMoney(selected.p75, { digits: 0 })}`],
                    ["Sellers", selected.sellerCount ? formatNumber(selected.sellerCount) : "n/a"],
                    ["Reported sold", formatNumber(selected.soldCount)],
                  ].map(([l, v]) => (
                    <div key={l} className="rounded-md border border-border p-2">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{l}</p>
                      <p className="mt-0.5 text-sm font-medium tabular">{v}</p>
                    </div>
                  ))}
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">Price distribution (active listings) · dashed line = median</p>
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={histogram} margin={{ top: 8, right: 8, bottom: 0, left: -20 }} barCategoryGap={2}>
                        <CartesianGrid {...gridProps} />
                        <XAxis dataKey="from" {...axisProps} tickFormatter={(v) => formatMoney(v, { digits: 0 })} />
                        <YAxis {...axisProps} allowDecimals={false} />
                        <RTooltip
                          cursor={{ fill: "var(--accent)" }}
                          content={<ChartTooltip labelFormat={(l) => { const b = histogram.find((x) => x.from === Number(l)); return b ? `${formatMoney(b.from, { digits: 0 })} – ${formatMoney(b.to, { digits: 0 })}` : String(l); }} />}
                        />
                        {selected.median != null && histogram.length > 0 && (
                          <ReferenceLine
                            x={(histogram.find((b) => selected.median! >= b.from && selected.median! < b.to) ?? histogram[histogram.length - 1]).from}
                            stroke={C.ink}
                            strokeDasharray="4 3"
                          />
                        )}
                        <Bar dataKey="count" name="Listings" radius={BAR_RADIUS} isAnimationActive={false}>
                          {histogram.map((b) => (
                            <Cell key={b.from} fill={C.s1} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">Active supply over time (recorded hourly by the scanner)</p>
                  {supply.length < 2 ? (
                    <ChartEmpty height={150}>Supply history appears after the scanner has recorded this market at least twice (at most hourly).</ChartEmpty>
                  ) : (
                    <div className="h-40">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={supply} margin={{ top: 6, right: 8, bottom: 0, left: -20 }}>
                          <CartesianGrid {...gridProps} />
                          <XAxis dataKey="at" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => formatDate(t, false)} {...axisProps} minTickGap={40} />
                          <YAxis {...axisProps} allowDecimals={false} />
                          <RTooltip content={<ChartTooltip labelFormat={(l) => formatDate(Number(l))} />} />
                          <Line type="stepAfter" dataKey="activeCount" name="Active listings" stroke={C.s2} strokeWidth={2} dot={false} isAnimationActive={false} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
              <div className="max-h-[560px] overflow-y-auto rounded-md border border-border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-subtle text-[10px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-2 py-1.5 text-left font-medium">Listing</th>
                      <th className="px-2 py-1.5 text-left font-medium">Condition</th>
                      <th className="px-2 py-1.5 text-right font-medium">Price</th>
                      <th className="px-2 py-1.5 text-right font-medium">vs. median</th>
                      <th className="px-2 py-1.5 text-right font-medium">Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => {
                      const diff = selected.median ? m.product.price / selected.median - 1 : null;
                      return (
                        <tr key={m.product.id} className="border-t border-border/60 hover:bg-accent/40">
                          <td className="max-w-[220px] px-2 py-1.5">
                            <Link to={`/products/${encodeURIComponent(m.product.id)}`} className="flex items-center gap-2 hover:underline">
                              <ProductImage product={m.product} className="size-7 shrink-0 rounded" />
                              <span className="truncate">{m.product.title}</span>
                            </Link>
                          </td>
                          <td className="px-2 py-1.5 text-muted-foreground">{CONDITION_LABELS[m.product.condition]}</td>
                          <td className="px-2 py-1.5 text-right">
                            <Money value={m.product.price} />
                          </td>
                          <td className={`px-2 py-1.5 text-right tabular ${diff != null && diff < -0.1 ? "text-positive" : diff != null && diff > 0.1 ? "text-negative" : ""}`}>
                            {formatPct(diff, 0, true)}
                          </td>
                          <td className="px-2 py-1">
                            <div className="flex justify-end">
                              <ScoreRing value={m.analysis.opportunity.value} size={26} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Biggest discounts vs. market</CardTitle>
            <CardDescription>Price relative to the median of each listing's comparable group.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col">
            {discounts.length === 0 && <p className="py-4 text-xs text-muted-foreground">No listings with a comparable market yet.</p>}
            {discounts.map((r) => (
              <Link key={r.product.id} to={`/products/${encodeURIComponent(r.product.id)}`} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs hover:bg-accent/60">
                <ProductImage product={r.product} className="size-8 shrink-0 rounded" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{r.product.title}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    median {formatMoney(r.analysis.market?.median, { digits: 0 })} · {r.analysis.market?.activeCount} comparables
                  </span>
                </span>
                <Money value={r.product.price} />
                <span className="w-14 text-right font-semibold tabular text-positive">−{formatPct(r.analysis.discountVsMarket.value)}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TrendingDown className="size-4 text-info" /> Observed price cuts
            </CardTitle>
            <CardDescription>Listings whose price fell since you first observed them.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col">
            {drops.length === 0 && <p className="py-4 text-xs text-muted-foreground">No price cuts observed yet. They appear when the same listing is observed again at a lower price.</p>}
            {drops.map(({ r, drop }) => (
              <Link key={r.product.id} to={`/products/${encodeURIComponent(r.product.id)}`} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs hover:bg-accent/60">
                <ProductImage product={r.product} className="size-8 shrink-0 rounded" />
                <span className="min-w-0 flex-1 truncate">{r.product.title}</span>
                <span className="text-muted-foreground line-through tabular">{formatMoney(r.product.firstObservedPrice, { digits: 0 })}</span>
                <Money value={r.product.price} />
                <span className="w-12 text-right font-semibold tabular text-info">−{formatPct(drop)}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
