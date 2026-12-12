import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import { ArrowLeft, ChevronDown, CircleAlert, ExternalLink, Flame, Lightbulb, Sparkles } from "lucide-react";
import type { Metric, Product, Score, SavedStatus } from "@/types";
import { CONDITION_LABELS, SAVED_STATUS_LABELS } from "@/types";
import { db } from "@/database/db";
import { useSettings } from "@/hooks/useSettings";
import { summaryParagraph } from "@/services/ranking/explain";
import { realizedProfit } from "@/services/profitability/profit";
import { updateSaved } from "@/services/saved/savedService";
import { formatAgo, formatDate, formatHours, formatMoney, formatNumber, formatPct, PROVENANCE_LABEL } from "@/utils/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { NumberInput, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { SimpleSelect } from "@/components/ui/select";
import { Spinner } from "@/components/ui/misc";
import { EmptyState } from "@/components/ui/feedback";
import { Money, ProvenanceDot, ProvenanceLegend, ScoreBar, ScoreRing, TierBadge } from "@/components/products/score";
import { ProductImage, SaveMenu, SourceBadge } from "@/components/products/bits";
import { SimilarListingsCard } from "@/components/products/SimilarListings";
import { axisProps, C, ChartEmpty, ChartTooltip, gridProps } from "@/components/charts/kit";

const BASIS_LABEL = {
  "user-override": "Your estimate",
  "similar-titles": "Similar titles: median + markup (estimate)",
  "verified-sales": "Your recorded sales (verified)",
  "observed-sales": "Comparables reported sold",
  "active-asking": "Active asking prices (estimate)",
  none: "Unavailable",
};

function MiniLine({ data, dataKey, name, format, color = C.s1, step }: { data: Array<Record<string, number | null>>; dataKey: string; name: string; format: (v: number) => string; color?: string; step?: boolean }) {
  const points = data.filter((d) => d[dataKey] != null);
  if (points.length < 2) return <ChartEmpty height={160}>{points.length === 1 ? "Only one observation so far: history appears after the next observation." : "No observations with this metric."}</ChartEmpty>;
  return (
    <div className="h-40">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 6, right: 8, bottom: 0, left: -12 }}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} scale="time" tickFormatter={(t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short" })} {...axisProps} minTickGap={40} />
          <YAxis {...axisProps} tickFormatter={(v) => format(v)} width={56} />
          <RTooltip content={<ChartTooltip format={format} labelFormat={(l) => formatDate(Number(l))} />} cursor={{ stroke: C.ink, strokeDasharray: "3 3" }} />
          <Line type={step ? "stepAfter" : "monotone"} dataKey={dataKey} name={name} stroke={color} strokeWidth={2} dot={points.length <= 12 ? { r: 3, strokeWidth: 0, fill: color } : false} activeDot={{ r: 4 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function ScoreDetail({ label, score, hint }: { label: string; score: Score; hint?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border border-border">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 p-2.5 text-left cursor-pointer">
        <div className="flex-1">
          <ScoreBar label={label} value={score.value} confidence={score.confidence} hint={hint} />
        </div>
        <span className="w-16 text-right text-[11px] text-muted-foreground tabular">{formatPct(score.confidence)} conf.</span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <table className="w-full border-t border-border text-xs">
          <tbody>
            {score.components.map((c) => (
              <tr key={c.key} className="border-b border-border/50 last:border-0">
                <td className="px-2.5 py-1.5 text-muted-foreground">{c.label}</td>
                <td className="px-2 py-1.5 text-right tabular text-muted-foreground">w {c.weight}</td>
                <td className="px-2 py-1.5">{c.detail}</td>
                <td className={cn("px-2.5 py-1.5 text-right font-medium tabular", c.score == null && "text-muted-foreground")}>{c.score == null ? "n/a" : Math.round(c.score)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

function MetricRow({ label, metric, format }: { label: string; metric: Metric; format: (v: number) => string }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 text-xs">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <ProvenanceDot provenance={metric.provenance} note={metric.note} />
        {label}
      </span>
      <span className={cn("tabular", metric.value == null && "text-muted-foreground")} title={metric.note}>
        {metric.value == null ? PROVENANCE_LABEL.unavailable : format(metric.value)}
      </span>
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/50 py-1.5 text-xs last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{children ?? <span className="text-muted-foreground">Not provided</span>}</span>
    </div>
  );
}

export default function ProductDetail() {
  const { id: rawId } = useParams();
  const id = decodeURIComponent(rawId ?? "");
  const navigate = useNavigate();
  const { settings } = useSettings();
  const data = useLiveQuery(async () => {
    const [product, analysis, saved, snapshots, history] = await Promise.all([
      db.products.get(id),
      db.analyses.get(id),
      db.saved.get(id),
      db.snapshots.where("productId").equals(id).sortBy("observedAt"),
      db.scoreHistory.where("productId").equals(id).sortBy("at"),
    ]);
    const comparables: Product[] = analysis?.market ? ((await db.products.bulkGet(analysis.market.comparableIds.slice(0, 12))).filter(Boolean) as Product[]) : [];
    const supply = analysis?.market ? await db.marketSnapshots.where("groupKey").equals(analysis.market.groupKey).sortBy("at") : [];
    const profiles = await db.profiles.toArray();
    const rules = await db.rules.toArray();
    return { product, analysis, saved, snapshots, history, comparables, supply, profiles, rules };
  }, [id]);
  const [imageIndex, setImageIndex] = useState(0);
  const [notes, setNotes] = useState<string | null>(null);
  useEffect(() => setNotes(null), [id]);

  const series = useMemo(() => {
    if (!data) return { snaps: [], hist: [], supply: [] };
    return {
      snaps: data.snapshots.map((s) => ({ t: s.observedAt, price: s.price, favourites: s.favourites, views: s.views })),
      hist: data.history.map((h) => ({ t: h.at, opportunity: h.opportunity, selling: h.sellingLikelihood, net: h.netProfit })),
      supply: data.supply.map((m) => ({ t: m.at, count: m.activeCount, median: m.median })),
    };
  }, [data]);

  if (!data)
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  const { product: p, analysis: a, saved } = data;
  if (!p)
    return (
      <EmptyState icon={CircleAlert} title="Product not found" action={<Button onClick={() => navigate("/scanner")}>Back to scanner</Button>}>
        It may have been deleted or the local database was reset.
      </EmptyState>
    );
  if (!a)
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner /> Analysing…
      </div>
    );

  const d = a.demandSignals;
  const realized = saved ? realizedProfit(saved) : null;
  const matchedProfiles = data.profiles.filter((x) => a.matchedProfileIds.includes(x.id));
  const matchedRules = data.rules.filter((x) => a.matchedRuleIds.includes(x.id));
  const undetermined = data.rules.filter((x) => a.undeterminedRuleIds.includes(x.id));
  const pr = a.profit;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start gap-4">
        <Button variant="ghost" size="icon-sm" onClick={() => navigate(-1)} aria-label="Back">
          <ArrowLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <TierBadge tier={a.tier} />
            {a.highPriority && (
              <Badge variant="warning">
                <Flame /> High priority
              </Badge>
            )}
            {a.flagged && (
              <Badge variant="info">
                <Sparkles /> Rule-flagged
              </Badge>
            )}
            <SourceBadge product={p} />
            <Badge variant={p.status === "active" ? "positive" : p.status === "reserved" ? "warning" : "negative"}>
              {p.status}
              {!p.statusReported && " (assumed)"}
            </Badge>
            {a.excludedReason && <Badge variant="outline">Excluded: {a.excludedReason}</Badge>}
          </div>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight">{p.title}</h2>
          <p className="text-sm text-muted-foreground">{[p.brand, p.category, p.subcategory, p.size, CONDITION_LABELS[p.condition]].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex items-center gap-3">
          {p.url && (
            <Button asChild variant="secondary" size="sm">
              <a href={p.url} target="_blank" rel="noreferrer noopener">
                <ExternalLink /> Open listing
              </a>
            </Button>
          )}
          <SaveMenu productId={p.id} saved={saved} size="sm" />
          <ScoreRing value={a.opportunity.value} confidence={a.opportunity.confidence} size={64} />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_340px]">
        {/* Left: gallery & info */}
        <div className="flex flex-col gap-4">
          <Card className="overflow-hidden">
            <ProductImage product={p} index={imageIndex} className="aspect-square w-full" />
            {p.images.length > 1 && (
              <div className="flex gap-1.5 overflow-x-auto p-2">
                {p.images.map((src, i) => (
                  <button key={src} onClick={() => setImageIndex(i)} className={cn("shrink-0 rounded border-2 cursor-pointer", i === imageIndex ? "border-primary" : "border-transparent")}>
                    <ProductImage product={p} index={i} className="size-12 rounded-sm" />
                  </button>
                ))}
              </div>
            )}
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Listing</CardTitle>
            </CardHeader>
            <CardContent>
              <InfoRow label="Current price">
                <Money value={p.price} />
              </InfoRow>
              <InfoRow label="Original price">{p.originalPrice != null ? <Money value={p.originalPrice} /> : null}</InfoRow>
              <InfoRow label="Shipping (buyer)">{p.shippingPrice != null ? <Money value={p.shippingPrice} /> : <span className="text-muted-foreground">Not stated · default {formatMoney(settings.profit.inboundShipping)} used</span>}</InfoRow>
              <InfoRow label="Size">{p.size}</InfoRow>
              <InfoRow label="Colour">{p.colour}</InfoRow>
              <InfoRow label="Material">{p.material}</InfoRow>
              <InfoRow label="Gender / dept.">{p.gender}</InfoRow>
              <InfoRow label="Location">{[p.location, p.country].filter(Boolean).join(", ") || null}</InfoRow>
              <InfoRow label="Seller">{p.sellerName ?? p.sellerId}</InfoRow>
              <InfoRow label="Listed">{p.listedAt ? `${formatDate(p.listedAt)} (${formatAgo(p.listedAt)})` : null}</InfoRow>
              <InfoRow label="First seen">{formatDate(p.firstSeenAt)}</InfoRow>
              <InfoRow label="Last updated">{formatDate(p.lastSeenAt)}</InfoRow>
              <InfoRow label="Observations">{p.observationCount}</InfoRow>
              <InfoRow label="Price changes">{p.priceChangeCount}</InfoRow>
              <InfoRow label="Platform id">{p.externalId ? `${p.platform}:${p.externalId}` : <span className="text-muted-foreground">fingerprint {p.fingerprint}</span>}</InfoRow>
              {p.duplicateOf && (
                <InfoRow label="Duplicate of">
                  <Link className="text-primary hover:underline" to={`/products/${encodeURIComponent(p.duplicateOf)}`}>
                    original listing
                  </Link>
                </InfoRow>
              )}
              {p.description && <p className="mt-3 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">{p.description}</p>}
            </CardContent>
          </Card>
        </div>

        {/* Middle: analysis */}
        <div className="flex min-w-0 flex-col gap-4">
          <Card className="border-primary/25">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lightbulb className="size-4 text-primary" /> Why this product is an opportunity
              </CardTitle>
              <CardDescription>Generated only from metrics that were actually observed or derived.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm leading-relaxed">{summaryParagraph(a)}</p>
              {a.warnings.length > 0 && (
                <ul className="flex flex-col gap-1">
                  {a.warnings.map((w) => (
                    <li key={w} className="flex items-start gap-2 text-xs text-warning">
                      <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {w}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Score breakdown</CardTitle>
              <CardDescription>Click a score to see every component, its weight and its input. Bar opacity reflects confidence.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <ScoreDetail label="Opportunity (overall)" score={a.opportunity} />
              <ScoreDetail label="Profitability" score={a.scores.profitability} />
              <ScoreDetail label="Selling likelihood (estimated score, not a probability)" score={a.scores.sellingLikelihood} />
              <ScoreDetail label="Demand" score={a.scores.demand} />
              <ScoreDetail label="Low competition (higher = less competition)" score={a.scores.competition} />
              <ScoreDetail label="Freshness" score={a.scores.freshness} />
              <p className="text-[11px] text-muted-foreground">
                Overall = weighted average of available scores (weights × confidence), shrunk toward {settings.ranking.uncertaintyPrior} by missing evidence (evidence of {Math.round(settings.ranking.fullEvidenceAt * 100)}%+ counts as complete), then capped where
                listed in the warnings above.
              </p>
            </CardContent>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Price history</CardTitle>
                <CardDescription>{p.observationCount} observation(s)</CardDescription>
              </CardHeader>
              <CardContent>
                <MiniLine data={series.snaps} dataKey="price" name="Price" format={(v) => formatMoney(v, { digits: 0 })} step />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Favourites history</CardTitle>
                <CardDescription>Observed counts</CardDescription>
              </CardHeader>
              <CardContent>
                <MiniLine data={series.snaps} dataKey="favourites" name="Favourites" format={(v) => formatNumber(v)} color={C.s3} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Opportunity score history</CardTitle>
                <CardDescription>Recorded on each meaningful change</CardDescription>
              </CardHeader>
              <CardContent>
                <MiniLine data={series.hist} dataKey="opportunity" name="Opportunity" format={(v) => formatNumber(v)} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Comparable supply</CardTitle>
                <CardDescription>{a.market ? `Active listings in “${a.market.levelLabel}”` : "No comparable market"}</CardDescription>
              </CardHeader>
              <CardContent>
                <MiniLine data={series.supply} dataKey="count" name="Active comparables" format={(v) => formatNumber(v)} color={C.s2} step />
              </CardContent>
            </Card>
            {series.snaps.some((s) => s.views != null) && (
              <Card className="md:col-span-2">
                <CardHeader>
                  <CardTitle>Engagement (views)</CardTitle>
                </CardHeader>
                <CardContent>
                  <MiniLine data={series.snaps} dataKey="views" name="Views" format={(v) => formatNumber(v)} />
                </CardContent>
              </Card>
            )}
          </div>

          <SimilarListingsCard product={p} analysis={a} />

          <Card>
            <CardHeader>
              <CardTitle>Market analysis</CardTitle>
              <CardDescription>
                {a.market
                  ? `Comparable group: ${a.market.levelLabel}. Counts reflect listings in your local data only.`
                  : `Fewer than ${settings.profit.minComparables} comparable listings in your data (needs at least a category).`}
              </CardDescription>
            </CardHeader>
            {a.market && (
              <CardContent className="flex flex-col gap-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    ["Active comparables", formatNumber(a.market.activeCount)],
                    ["Average price", formatMoney(a.market.mean)],
                    ["Median price", formatMoney(a.market.median)],
                    ["Price range (P25–P75)", `${formatMoney(a.market.p25, { digits: 0 })}–${formatMoney(a.market.p75, { digits: 0 })}`],
                    ["Distinct sellers", a.market.sellerCount ? formatNumber(a.market.sellerCount) : "n/a"],
                    ["Median favourites", formatNumber(a.market.medianFavourites, 1)],
                    ["Reported sold", `${a.market.soldCount}${a.market.soldMedian != null ? ` · med. ${formatMoney(a.market.soldMedian, { digits: 0 })}` : ""}`],
                    ["Sell-through", a.market.sellThrough == null ? "n/a" : `${formatPct(a.market.sellThrough)} (n=${a.market.sellThroughSample})`],
                  ].map(([label, v]) => (
                    <div key={label} className="rounded-md border border-border p-2">
                      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
                      <p className="mt-0.5 text-sm font-medium tabular">{v}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-col">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">Cheapest comparable listings</p>
                  {data.comparables.map((c) => (
                    <Link key={c.id} to={`/products/${encodeURIComponent(c.id)}`} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent/60">
                      <ProductImage product={c} className="size-8 shrink-0 rounded" />
                      <span className="min-w-0 flex-1 truncate text-xs">{c.title}</span>
                      <span className="text-[11px] text-muted-foreground">{CONDITION_LABELS[c.condition]}</span>
                      <span className="w-16 text-right text-xs font-medium">
                        <Money value={c.price} />
                      </span>
                    </Link>
                  ))}
                </div>
              </CardContent>
            )}
          </Card>
        </div>

        {/* Right: money & tracking */}
        <div className="flex flex-col gap-4 lg:col-span-2 xl:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>Financial analysis</CardTitle>
              <CardDescription>All profit figures are estimates unless you record actual prices below.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                {[
                  ["Est. net profit", <Money key="n" value={pr.netProfit} signed />],
                  ["Margin", formatPct(pr.margin)],
                  ["ROI", formatPct(pr.roi)],
                  ["Est. gross profit", <Money key="g" value={pr.grossProfit} signed />],
                ].map(([label, v]) => (
                  <div key={label as string} className="rounded-md border border-border p-2">
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
                    <p className="mt-0.5 text-base font-semibold tabular">{v}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-md bg-subtle p-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Estimated resale</span>
                  <span className="font-medium">
                    <Money value={a.resale.value} estimated />
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {BASIS_LABEL[a.resale.basis]} · {formatPct(a.resale.confidence)} confidence. {a.resale.note}
                </p>
              </div>
              <table className="w-full text-xs">
                <tbody className="[&_td]:py-1">
                  <tr>
                    <td className="text-muted-foreground">Purchase price</td>
                    <td className="text-right tabular">{formatMoney(pr.purchasePrice)}</td>
                  </tr>
                  <tr>
                    <td className="text-muted-foreground">Buyer fees</td>
                    <td className="text-right tabular">{formatMoney(pr.buyerFees)}</td>
                  </tr>
                  <tr>
                    <td className="text-muted-foreground">Inbound shipping</td>
                    <td className="text-right tabular">{formatMoney(pr.inboundShipping)}</td>
                  </tr>
                  <tr className="border-t border-border font-medium">
                    <td>Estimated purchase cost</td>
                    <td className="text-right tabular">{formatMoney(pr.purchaseCost)}</td>
                  </tr>
                  <tr>
                    <td className="text-muted-foreground">Packaging</td>
                    <td className="text-right tabular">{formatMoney(pr.packaging)}</td>
                  </tr>
                  <tr>
                    <td className="text-muted-foreground">Cleaning / repair</td>
                    <td className="text-right tabular">{formatMoney(pr.repair)}</td>
                  </tr>
                  <tr>
                    <td className="text-muted-foreground">Outbound shipping (seller)</td>
                    <td className="text-right tabular">{formatMoney(pr.outboundShipping)}</td>
                  </tr>
                  <tr>
                    <td className="text-muted-foreground">Other expenses</td>
                    <td className="text-right tabular">{formatMoney(pr.other)}</td>
                  </tr>
                  <tr>
                    <td className="text-muted-foreground">Selling fees</td>
                    <td className="text-right tabular">{formatMoney(pr.sellingFees)}</td>
                  </tr>
                  <tr className="border-t border-border font-medium">
                    <td>Total cost + fees</td>
                    <td className="text-right tabular">{pr.sellingFees == null ? "—" : formatMoney(pr.totalCost + pr.sellingFees)}</td>
                  </tr>
                </tbody>
              </table>
              <Field label="Override resale estimate" hint="Your own estimate replaces the model for this product (counted as user input, not verified).">
                <NumberInput
                  value={saved?.resaleOverride}
                  onValueChange={(v) => void updateSaved(p.id, { resaleOverride: v })}
                  placeholder={a.resale.value != null ? `model: ${a.resale.value}` : "none"}
                  suffix={settings.general.currency}
                />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Demand & engagement</CardTitle>
            </CardHeader>
            <CardContent>
              <MetricRow label="Favourites" metric={d.favourites} format={(v) => formatNumber(v)} />
              <MetricRow label="Gained last 2h" metric={d.favouritesGained2h} format={(v) => `+${formatNumber(v)}`} />
              <MetricRow label="Gained last 24h" metric={d.favouritesGained24h} format={(v) => `+${formatNumber(v)}`} />
              <MetricRow label="Growth (24h)" metric={d.favouriteGrowthPct24h} format={(v) => formatPct(v, 0, true)} />
              <MetricRow label="Velocity while tracked" metric={d.favouriteVelocityPerDay} format={(v) => `${formatNumber(v, 1)}/day`} />
              <MetricRow label="Favourites/day since listed" metric={d.favouritesPerDaySinceListing} format={(v) => `${formatNumber(v, 1)}/day`} />
              <MetricRow label="Views" metric={d.views} format={(v) => formatNumber(v)} />
              <MetricRow label="Brand popularity" metric={d.brandPopularity} format={(v) => `${formatNumber(v, 2)}×`} />
              <MetricRow label="Category popularity" metric={d.categoryPopularity} format={(v) => `${formatNumber(v, 2)}×`} />
              <MetricRow label="Below market by" metric={a.discountVsMarket} format={(v) => formatPct(v, 0)} />
              <MetricRow label="Price reduced by" metric={a.priceDropPct} format={(v) => formatPct(v, 0)} />
              <MetricRow label="Listing age" metric={a.listingAgeHours} format={(v) => formatHours(v)} />
              <div className="mt-3 border-t border-border pt-2">
                <ProvenanceLegend />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Tracking & results</CardTitle>
              <CardDescription>Record what actually happened. Realized sales also become verified resale evidence for comparable items.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Field label="Status">
                <SimpleSelect<SavedStatus>
                  value={saved?.status}
                  placeholder="Not saved"
                  onValueChange={(status) => void updateSaved(p.id, { status })}
                  options={(Object.keys(SAVED_STATUS_LABELS) as SavedStatus[]).map((s) => ({ value: s, label: SAVED_STATUS_LABELS[s] }))}
                />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Actual purchase price">
                  <NumberInput value={saved?.actualPurchasePrice} onValueChange={(v) => void updateSaved(p.id, { actualPurchasePrice: v, purchasedAt: v != null ? (saved?.purchasedAt ?? Date.now()) : undefined })} suffix={settings.general.currency} />
                </Field>
                <Field label="Extra costs">
                  <NumberInput value={saved?.actualExtraCosts} onValueChange={(v) => void updateSaved(p.id, { actualExtraCosts: v })} suffix={settings.general.currency} />
                </Field>
                <Field label="Actual sale price">
                  <NumberInput value={saved?.actualSalePrice} onValueChange={(v) => void updateSaved(p.id, { actualSalePrice: v, soldAt: v != null ? (saved?.soldAt ?? Date.now()) : undefined })} suffix={settings.general.currency} />
                </Field>
                <Field label="Sale fees paid">
                  <NumberInput value={saved?.actualSaleFees} onValueChange={(v) => void updateSaved(p.id, { actualSaleFees: v })} suffix={settings.general.currency} />
                </Field>
              </div>
              <div className="flex items-center justify-between rounded-md bg-subtle p-2.5 text-xs">
                <span className="text-muted-foreground">Realized profit (verified)</span>
                <span className="text-sm font-semibold">{realized == null ? <span className="text-muted-foreground">record both prices</span> : <Money value={realized} signed />}</span>
              </div>
              <Field label="Notes">
                <Textarea
                  value={notes ?? saved?.notes ?? ""}
                  onChange={(e) => setNotes(e.target.value)}
                  onBlur={() => notes != null && notes !== (saved?.notes ?? "") && void updateSaved(p.id, { notes })}
                  placeholder="Condition details, negotiation, where to resell…"
                />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Profiles & rules</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-xs">
              <div className="flex flex-wrap gap-1">
                {matchedProfiles.length === 0 && <span className="text-muted-foreground">No active profile matches.</span>}
                {matchedProfiles.map((x) => (
                  <Badge key={x.id} variant="outline">
                    <span className="size-1.5 rounded-full" style={{ background: x.colour }} /> {x.name}
                  </Badge>
                ))}
              </div>
              <div className="flex flex-wrap gap-1">
                {matchedRules.map((x) => (
                  <Badge key={x.id} variant="info">
                    ✓ {x.name}
                  </Badge>
                ))}
                {undetermined.map((x) => (
                  <Badge key={x.id} variant="outline" title="Could not be decided: a required metric is unavailable">
                    ? {x.name}
                  </Badge>
                ))}
                {matchedRules.length === 0 && undetermined.length === 0 && <span className="text-muted-foreground">No rule matches.</span>}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Observation log</CardTitle>
          <CardDescription>Every stored snapshot of this listing.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="max-h-72 overflow-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-subtle text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  {["Observed", "Price", "Favourites", "Views", "Status", "Source"].map((h) => (
                    <th key={h} className="px-3 py-1.5 text-left font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...data.snapshots].reverse().map((s) => (
                  <tr key={s.id} className="border-t border-border/60">
                    <td className="px-3 py-1.5 tabular">{formatDate(s.observedAt)}</td>
                    <td className="px-3 py-1.5 tabular">{formatMoney(s.price)}</td>
                    <td className="px-3 py-1.5 tabular">{s.favourites ?? <span className="text-muted-foreground">n/a</span>}</td>
                    <td className="px-3 py-1.5 tabular">{s.views ?? <span className="text-muted-foreground">n/a</span>}</td>
                    <td className="px-3 py-1.5">{s.status}</td>
                    <td className="px-3 py-1.5 text-muted-foreground">{s.source}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
