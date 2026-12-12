import { useNavigate } from "react-router-dom";
import { Clock, Flame, Heart, Sparkles, TrendingDown, Zap } from "lucide-react";
import type { Row } from "@/hooks/useProducts";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tooltip } from "@/components/ui/tooltip";
import { formatHours, formatNumber, formatPct } from "@/utils/format";
import { Money, ScoreBar, ScoreRing, TierBadge } from "./score";
import { Checkbox } from "@/components/ui/checkbox";
import { OpenListingLink, ProductImage, SaveMenu, SourceBadge } from "./bits";

export function ProductCard({ row, rank, selected, onToggleSelect }: { row: Row; rank?: number; selected?: boolean; onToggleSelect?: () => void }) {
  const { product: p, analysis: a, saved } = row;
  const navigate = useNavigate();
  const d = a.demandSignals;
  const velocity = d.favouriteVelocityPerDay.value ?? d.favouritesGained24h.value ?? d.favouritesPerDaySinceListing.value;
  return (
    <Card
      role="link"
      tabIndex={0}
      onClick={() => navigate(`/products/${encodeURIComponent(p.id)}`)}
      onKeyDown={(e) => e.key === "Enter" && navigate(`/products/${encodeURIComponent(p.id)}`)}
      className="group flex cursor-pointer flex-col overflow-hidden transition-colors hover:border-muted-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <div className="flex gap-3 p-3">
        <div className="relative">
          <ProductImage product={p} className="size-20 rounded-md" />
          {rank != null && <span className="absolute -left-1.5 -top-1.5 rounded-md border border-border bg-popover px-1.5 text-[10px] font-semibold tabular">#{rank}</span>}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium leading-tight" title={p.title}>
                {p.title}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {[p.brand, p.category, p.size].filter(Boolean).join(" · ") || "No brand/category"}
              </p>
            </div>
            <ScoreRing value={a.opportunity.value} confidence={a.opportunity.confidence} size={40} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1">
            <TierBadge tier={a.tier} />
            {a.highPriority && (
              <Badge variant="warning">
                <Flame /> Priority
              </Badge>
            )}
            {a.flagged && !a.highPriority && (
              <Badge variant="info">
                <Sparkles /> Rule
              </Badge>
            )}
            <SourceBadge product={p} />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-4 gap-px border-y border-border bg-border text-center">
        {[
          { label: "Price", node: <Money value={p.price} /> },
          { label: "Resale", node: <Money value={a.resale.value} estimated /> },
          { label: "Net profit", node: <Money value={a.profit.netProfit} signed estimated /> },
          { label: "Margin", node: <span className="tabular">{formatPct(a.profit.margin)}</span> },
        ].map((x) => (
          <div key={x.label} className="bg-card px-1 py-2">
            <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{x.label}</p>
            <p className="mt-0.5 text-sm font-medium">{x.node}</p>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 px-3 py-2.5">
        <ScoreBar label="Selling likelihood" value={a.scores.sellingLikelihood.value} confidence={a.scores.sellingLikelihood.confidence} hint="Estimated score, not a calibrated probability." />
        <ScoreBar label="Demand" value={a.scores.demand.value} confidence={a.scores.demand.confidence} />
      </div>
      <div className="flex items-center gap-3 px-3 pb-2 text-[11px] text-muted-foreground">
        {onToggleSelect && (
          <span onClick={(e) => e.stopPropagation()} className="inline-flex">
            <Checkbox checked={!!selected} onCheckedChange={onToggleSelect} aria-label={`Select ${p.title}`} />
          </span>
        )}
        <Tooltip content={d.favourites.value == null ? "Favourites not provided by the source" : undefined}>
          <span className="inline-flex items-center gap-1">
            <Heart className="size-3" /> {formatNumber(d.favourites.value)}
          </span>
        </Tooltip>
        {velocity != null && (
          <span className="inline-flex items-center gap-1">
            <Zap className="size-3" /> {formatNumber(velocity, 1)}/day
          </span>
        )}
        <Tooltip content={a.listingAgeHours.value == null ? "Listing date unknown: time since first seen" : "Listing age"}>
          <span className="inline-flex items-center gap-1">
            <Clock className="size-3" /> {a.listingAgeHours.value != null ? formatHours(a.listingAgeHours.value) : `${formatHours(a.hoursSinceFirstSeen)}*`}
          </span>
        </Tooltip>
        {p.priceChangeCount > 0 && (
          <span className="inline-flex items-center gap-1">
            <TrendingDown className="size-3" /> {p.priceChangeCount}
          </span>
        )}
        <span className="ml-auto flex items-center" onClick={(e) => e.stopPropagation()}>
          <OpenListingLink url={p.url} />
          <SaveMenu productId={p.id} saved={saved} />
        </span>
      </div>
      {a.reasons.length > 0 && (
        <div className="border-t border-border bg-subtle px-3 py-2">
          <p className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
            <span className="font-medium text-foreground/80">Why: </span>
            {a.reasons.slice(0, 2).join(" ")}
          </p>
        </div>
      )}
    </Card>
  );
}
