import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { BarChart3, Table2 } from "lucide-react";
import { db } from "@/database/db";
import { useFilterOptions, useRows, type Row } from "@/hooks/useProducts";
import { useSettings } from "@/hooks/useSettings";
import { realizedProfit } from "@/services/profitability/profit";
import { mean, median } from "@/utils/stats";
import { formatDate, formatMoney, formatNumber, formatPct } from "@/utils/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SimpleSelect } from "@/components/ui/select";
import { MultiSelect } from "@/components/ui/multi-select";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, StatCard } from "@/components/dashboard/StatCard";
import { Money, ScoreRing } from "@/components/products/score";
import { axisProps, BAR_RADIUS, C, ChartEmpty, ChartTooltip, gridProps, HBAR_RADIUS, Legend } from "@/components/charts/kit";
import { Activity, Coins, Percent, ShoppingBag } from "lucide-react";

const RANGES = [
  { value: "7", label: "First seen: last 7 days" },
  { value: "30", label: "First seen: last 30 days" },
  { value: "90", label: "First seen: last 90 days" },
  { value: "all", label: "All time" },
];

interface GroupStat {
  key: string;
  n: number;
  value: number;
  extra?: string;
}

function groupBy(rows: Row[], key: (r: Row) => string | undefined, value: (rs: Row[]) => number | null, minN = 2, extra?: (rs: Row[]) => string): GroupStat[] {
  const m = new Map<string, Row[]>();
  for (const r of rows) {
    const k = key(r);
    if (!k) continue;
    const list = m.get(k) ?? [];
    list.push(r);
    m.set(k, list);
  }
  const out: GroupStat[] = [];
  for (const [k, rs] of m) {
    if (rs.length < minN) continue;
    const v = value(rs);
    if (v != null && Number.isFinite(v)) out.push({ key: k, n: rs.length, value: v, extra: extra?.(rs) });
  }
  return out;
}

/** Rounds an axis bound away from zero to a "nice" value (1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8 × 10^n) so no stray tick appears at the raw data extreme. */
function niceBound(v: number): number {
  if (v === 0 || !Number.isFinite(v)) return 0;
  const a = Math.abs(v);
  const p = 10 ** Math.floor(Math.log10(a));
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((x) => x >= a) ?? 10 * p;
  return Math.sign(v) * step;
}

function HBarCard({
  title,
  description,
  data,
  format,
  polarity,
  valueLabel,
  empty,
}: {
  title: string;
  description: string;
  data: GroupStat[];
  format: (v: number) => string;
  polarity?: boolean;
  valueLabel: string;
  empty: string;
}) {
  const [table, setTable] = useState(false);
  const top = data.slice(0, 10);
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-2">
        <div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <Button size="icon-sm" variant="ghost" onClick={() => setTable((t) => !t)} aria-label={table ? "Show chart" : "Show table"}>
          {table ? <BarChart3 /> : <Table2 />}
        </Button>
      </CardHeader>
      <CardContent>
        {top.length === 0 ? (
          <ChartEmpty>{empty}</ChartEmpty>
        ) : table ? (
          <table className="w-full text-xs">
            <thead className="text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="py-1 text-left font-medium">Name</th>
                <th className="py-1 text-right font-medium">Listings</th>
                <th className="py-1 text-right font-medium">{valueLabel}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key} className="border-t border-border/50">
                  <td className="py-1">{d.key}</td>
                  <td className="py-1 text-right tabular text-muted-foreground">{d.n}</td>
                  <td className="py-1 text-right font-medium tabular">{format(d.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div style={{ height: Math.max(120, top.length * 28 + 24) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={top} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: polarity ? 44 : 0 }} barCategoryGap={6}>
                <CartesianGrid {...gridProps} vertical horizontal={false} />
                <XAxis type="number" {...axisProps} tickFormatter={format} domain={[(min: number) => niceBound(Math.min(0, min * 1.2)), (max: number) => niceBound(Math.max(0, max))]} />
                <YAxis type="category" dataKey="key" {...axisProps} width={110} tick={{ fill: C.ink, fontSize: 11 }} interval={0} />
                {polarity && <ReferenceLine x={0} stroke={C.ink} />}
                <RTooltip cursor={{ fill: "var(--accent)" }} content={<ChartTooltip format={format} />} />
                <Bar
                  dataKey="value"
                  name={valueLabel}
                  radius={HBAR_RADIUS}
                  maxBarSize={18}
                  isAnimationActive={false}
                  label={(props: { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown }) => {
                    const x = Number(props.x ?? 0);
                    const w = Number(props.width ?? 0);
                    const v = Number(props.value);
                    const neg = v < 0;
                    // Place the value just outside the bar's outer end, whichever side that is.
                    const end = neg ? Math.min(x, x + w) - 4 : Math.max(x, x + w) + 4;
                    return (
                      <text x={end} y={Number(props.y ?? 0) + Number(props.height ?? 0) / 2} dy={4} fontSize={11} fill="var(--foreground)" textAnchor={neg ? "end" : "start"}>
                        {format(v)}
                      </text>
                    );
                  }}
                >
                  {top.map((d) => (
                    <Cell key={d.key} fill={polarity ? (d.value >= 0 ? C.good : C.bad) : C.s1} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function Analytics() {
  const { rows } = useRows();
  const { settings } = useSettings();
  const options = useFilterOptions();
  const [range, setRange] = useState("all");
  const [brands, setBrands] = useState<string[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const history = useLiveQuery(() => db.scoreHistory.toArray(), [], []);

  const filtered = useMemo(() => {
    const since = range === "all" ? 0 : Date.now() - Number(range) * 86_400_000;
    return rows.filter(
      (r) =>
        !r.product.duplicateOf &&
        r.product.firstSeenAt >= since &&
        (brands.length === 0 || (r.product.brand && brands.includes(r.product.brand))) &&
        (categories.length === 0 || (r.product.category && categories.includes(r.product.category))),
    );
  }, [rows, range, brands, categories]);

  const a = useMemo(() => {
    const active = filtered.filter((r) => r.product.status === "active" || r.product.status === "reserved");
    const withNet = active.filter((r) => r.analysis.profit.netProfit != null);
    const medNet = (rs: Row[]) => median(rs.map((r) => r.analysis.profit.netProfit).filter((v): v is number => v != null));
    const byNet = (key: (r: Row) => string | undefined) => groupBy(withNet, key, medNet).sort((x, y) => y.value - x.value);
    const velocity = (r: Row) => r.analysis.demandSignals.favouriteVelocityPerDay.value ?? r.analysis.demandSignals.favouritesPerDaySinceListing.value;

    // Purchase vs resale by category
    const cats = groupBy(withNet, (r) => r.product.category, () => 0).map((g) => g.key);
    const priceVsResale = cats
      .map((c) => {
        const rs = withNet.filter((r) => r.product.category === c);
        return { key: c, n: rs.length, purchase: mean(rs.map((r) => r.product.price)) ?? 0, resale: mean(rs.map((r) => r.analysis.resale.value ?? 0)) ?? 0 };
      })
      .sort((x, y) => y.n - x.n)
      .slice(0, 8);

    // Opportunity over time (daily averages from recorded score history)
    const ids = new Set(filtered.map((r) => r.product.id));
    const days = new Map<number, number[]>();
    for (const h of history) {
      if (!ids.has(h.productId) || h.opportunity == null) continue;
      const day = Math.floor(h.at / 86_400_000) * 86_400_000;
      const list = days.get(day) ?? [];
      list.push(h.opportunity);
      days.set(day, list);
    }
    const timeline = [...days.entries()]
      .sort((x, y) => x[0] - y[0])
      .map(([t, vals]) => ({ t, avg: mean(vals), above: vals.filter((v) => v >= settings.notifications.scoreThreshold).length }));

    // Realized (verified) sales
    const sales = filtered.filter((r) => r.saved && realizedProfit(r.saved) != null);

    return {
      activeCount: active.length,
      avgPurchase: mean(active.map((r) => r.product.price)),
      avgResale: mean(withNet.map((r) => r.analysis.resale.value!).filter((v) => v != null)),
      avgMargin: mean(withNet.map((r) => r.analysis.profit.margin).filter((v): v is number => v != null)),
      withNet: withNet.length,
      brandsByProfit: byNet((r) => r.product.brand),
      categoriesByProfit: byNet((r) => r.product.category),
      popularBrands: groupBy(active, (r) => r.product.brand, (rs) => median(rs.map((r) => r.product.favourites).filter((v): v is number => v != null)), 2).sort((x, y) => y.value - x.value),
      growingCategories: groupBy(active, (r) => r.product.category, (rs) => mean(rs.map(velocity).filter((v): v is number => v != null)), 2).sort((x, y) => y.value - x.value),
      lowCompetition: groupBy(active, (r) => r.product.category, (rs) => mean(rs.map((r) => r.analysis.scores.competition.value).filter((v): v is number => v != null)), 2).sort((x, y) => y.value - x.value),
      priceVsResale,
      timeline,
      topDemand: [...active].filter((r) => r.analysis.scores.demand.value != null).sort((x, y) => y.analysis.scores.demand.value! - x.analysis.scores.demand.value!).slice(0, 10),
      sales,
      realizedTotal: sales.reduce((s, r) => s + realizedProfit(r.saved!)!, 0),
    };
  }, [filtered, history, settings.notifications.scoreThreshold]);

  if (rows.length === 0)
    return (
      <>
        <PageHeader title="Market Analytics" />
        <EmptyState icon={BarChart3} title="No data to analyse">
          Analytics are computed from the listings stored on this device. <Link to="/data" className="text-primary hover:underline">Import data</Link> to begin.
        </EmptyState>
      </>
    );

  return (
    <>
      <PageHeader
        title="Market Analytics"
        description="Aggregates of your stored listings. Profit and resale figures are model estimates; only the “Realized sales” section reflects completed transactions you recorded."
      />
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <SimpleSelect value={range} onValueChange={setRange} options={RANGES} className="w-52" />
        <div className="w-60">
          <MultiSelect value={brands} onChange={setBrands} options={options.brands} placeholder="All brands" creatable={false} />
        </div>
        <div className="w-60">
          <MultiSelect value={categories} onChange={setCategories} options={options.categories} placeholder="All categories" creatable={false} />
        </div>
        <span className="text-xs text-muted-foreground tabular">{filtered.length} listings in scope</span>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Avg. purchase price" value={formatMoney(a.avgPurchase)} sub={`${a.activeCount} active listings`} icon={ShoppingBag} />
        <StatCard label="Avg. est. resale" value={formatMoney(a.avgResale)} sub={`estimate · ${a.withNet} with resale est.`} icon={Coins} />
        <StatCard label="Avg. est. margin" value={formatPct(a.avgMargin)} sub="estimate" icon={Percent} />
        <StatCard
          label="Realized profit"
          value={formatMoney(a.realizedTotal)}
          sub={`${a.sales.length} completed sale(s) · verified`}
          icon={Activity}
          tone={a.realizedTotal > 0 ? "positive" : a.realizedTotal < 0 ? "negative" : undefined}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <HBarCard
          title="Most profitable brands"
          description="Median estimated net profit per listing (≥ 2 listings with a resale estimate)."
          data={a.brandsByProfit}
          format={(v) => formatMoney(v, { digits: 0 })}
          polarity
          valueLabel="Median est. net profit"
          empty="Needs at least 2 listings per brand with a resale estimate."
        />
        <HBarCard
          title="Most profitable categories"
          description="Median estimated net profit per listing."
          data={a.categoriesByProfit}
          format={(v) => formatMoney(v, { digits: 0 })}
          polarity
          valueLabel="Median est. net profit"
          empty="Needs at least 2 listings per category with a resale estimate."
        />

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Average purchase price vs. estimated resale value</CardTitle>
            <CardDescription>By category (largest 8). Resale values are estimates.</CardDescription>
          </CardHeader>
          <CardContent>
            {a.priceVsResale.length === 0 ? (
              <ChartEmpty>No categories with resale estimates yet.</ChartEmpty>
            ) : (
              <>
                <Legend
                  items={[
                    { label: "Avg. purchase price", color: C.s1 },
                    { label: "Avg. est. resale", color: C.s2 },
                  ]}
                />
                <div className="mt-2 h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={a.priceVsResale} margin={{ top: 8, right: 8, bottom: 0, left: -8 }} barGap={2}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="key" {...axisProps} interval={0} />
                      <YAxis {...axisProps} tickFormatter={(v) => formatMoney(v, { digits: 0 })} />
                      <RTooltip cursor={{ fill: "var(--accent)" }} content={<ChartTooltip format={(v) => formatMoney(v)} />} />
                      <Bar dataKey="purchase" name="Avg. purchase" fill={C.s1} radius={BAR_RADIUS} maxBarSize={26} isAnimationActive={false} />
                      <Bar dataKey="resale" name="Avg. est. resale" fill={C.s2} radius={BAR_RADIUS} maxBarSize={26} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <HBarCard
          title="Most popular brands"
          description="Median favourites per active listing (observed)."
          data={a.popularBrands}
          format={(v) => formatNumber(v, 1)}
          valueLabel="Median favourites"
          empty="No favourite counts in the data."
        />
        <HBarCard
          title="Fastest-growing categories"
          description="Mean favourites per day: observed velocity where tracked, otherwise average since listing."
          data={a.growingCategories}
          format={(v) => `${formatNumber(v, 1)}/d`}
          valueLabel="Favourites per day"
          empty="Needs repeated observations or listing dates."
        />
        <HBarCard
          title="Lowest-competition categories"
          description="Mean low-competition score (higher = fewer comparable listings & sellers in your data)."
          data={a.lowCompetition}
          format={(v) => formatNumber(v, 0)}
          valueLabel="Low-competition score"
          empty="Needs comparable markets (≥ 3 listings per category)."
        />

        <Card>
          <CardHeader>
            <CardTitle>Opportunity score over time</CardTitle>
            <CardDescription>Daily mean of recorded opportunity scores for listings in scope.</CardDescription>
          </CardHeader>
          <CardContent>
            {a.timeline.length < 2 ? (
              <ChartEmpty>History builds up as the scanner records scores over multiple days.</ChartEmpty>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={a.timeline} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => formatDate(t, false)} {...axisProps} minTickGap={40} />
                    <YAxis {...axisProps} domain={[0, 100]} />
                    <RTooltip content={<ChartTooltip format={(v) => formatNumber(v, 1)} labelFormat={(l) => formatDate(Number(l), false)} />} />
                    <Line dataKey="avg" name="Mean opportunity" stroke={C.s1} strokeWidth={2} dot={{ r: 3, strokeWidth: 0, fill: C.s1 }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Highest-demand products</CardTitle>
            <CardDescription>Top 10 by demand score.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col">
            {a.topDemand.map((r) => (
              <Link key={r.product.id} to={`/products/${encodeURIComponent(r.product.id)}`} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-xs hover:bg-accent/60">
                <span className="min-w-0 flex-1 truncate">{r.product.title}</span>
                <span className="text-muted-foreground tabular">{formatNumber(r.product.favourites)} favs</span>
                <span className="w-14 text-right">
                  <Money value={r.product.price} />
                </span>
                <ScoreRing value={r.analysis.scores.demand.value} size={28} />
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              Realized sales <Badge variant="positive">Verified</Badge>
            </CardTitle>
            <CardDescription>Completed flips where you recorded both purchase and sale prices. These are actual results, not estimates.</CardDescription>
          </CardHeader>
          <CardContent>
            {a.sales.length === 0 ? (
              <p className="py-4 text-xs text-muted-foreground">No completed sales recorded yet. Record actual prices on a product page.</p>
            ) : (
              <table className="w-full text-xs">
                <thead className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    {["Product", "Paid", "Sold for", "Extra costs + fees", "Realized profit", "vs. estimate at time of view"].map((h) => (
                      <th key={h} className="py-1 text-left font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {a.sales.map((r) => (
                    <tr key={r.product.id} className="border-t border-border/50">
                      <td className="max-w-[260px] truncate py-1.5">
                        <Link className="hover:underline" to={`/products/${encodeURIComponent(r.product.id)}`}>
                          {r.product.title}
                        </Link>
                      </td>
                      <td className="tabular">{formatMoney(r.saved!.actualPurchasePrice)}</td>
                      <td className="tabular">{formatMoney(r.saved!.actualSalePrice)}</td>
                      <td className="tabular">{formatMoney((r.saved!.actualExtraCosts ?? 0) + (r.saved!.actualSaleFees ?? 0))}</td>
                      <td className="font-medium">
                        <Money value={realizedProfit(r.saved!)} signed />
                      </td>
                      <td className="text-muted-foreground">
                        est. <Money value={r.analysis.profit.netProfit} signed />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
