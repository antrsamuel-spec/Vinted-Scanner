import { useNavigate } from "react-router-dom";
import { Flame, Sparkles } from "lucide-react";
import type { Row } from "@/hooks/useProducts";
import { formatHours, formatNumber, formatPct } from "@/utils/format";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { Money, ScoreRing, scoreTone } from "./score";
import { Checkbox } from "@/components/ui/checkbox";
import { OpenListingLink, ProductImage, SaveMenu, SourceBadge } from "./bits";

function ScoreCell({ value, confidence }: { value: number | null; confidence: number }) {
  const tone = scoreTone(value);
  return (
    <Tooltip content={`${formatPct(confidence)} confidence`}>
      <span
        className={cn("tabular font-medium", {
          "text-positive": tone === "positive",
          "text-warning": tone === "warning",
          "text-negative": tone === "negative",
          "text-muted-foreground": tone === "none",
        })}
      >
        {value == null ? "n/a" : Math.round(value)}
      </span>
    </Tooltip>
  );
}

export function ProductTable({
  rows,
  startRank = 1,
  selectedIds,
  onToggleSelect,
  onToggleAll,
}: {
  rows: Row[];
  startRank?: number;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  onToggleAll?: (ids: string[], select: boolean) => void;
}) {
  const navigate = useNavigate();
  const selectable = !!onToggleSelect;
  const pageIds = rows.map((r) => r.product.id);
  const selectedOnPage = selectable ? pageIds.filter((id) => selectedIds?.has(id)).length : 0;
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[980px] text-sm">
        <thead className="bg-subtle text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr className="border-b border-border">
            {selectable && (
              <th className="w-8 pl-3 py-2">
                <Checkbox
                  checked={selectedOnPage === 0 ? false : selectedOnPage === pageIds.length ? true : "indeterminate"}
                  onCheckedChange={() => onToggleAll?.(pageIds, selectedOnPage < pageIds.length)}
                  aria-label="Select all on this page"
                />
              </th>
            )}
            <th className="w-10 px-3 py-2 text-left font-medium">#</th>
            <th className="px-2 py-2 text-left font-medium">Product</th>
            <th className="px-2 py-2 text-center font-medium">Score</th>
            <th className="px-2 py-2 text-right font-medium">Price</th>
            <th className="px-2 py-2 text-right font-medium">Est. resale</th>
            <th className="px-2 py-2 text-right font-medium">Net profit</th>
            <th className="px-2 py-2 text-right font-medium">Margin</th>
            <th className="px-2 py-2 text-right font-medium">Selling</th>
            <th className="px-2 py-2 text-right font-medium">Demand</th>
            <th className="px-2 py-2 text-right font-medium">Low comp.</th>
            <th className="px-2 py-2 text-right font-medium">Favs</th>
            <th className="px-2 py-2 text-right font-medium">Age</th>
            <th className="px-2 py-2 text-right font-medium">Conf.</th>
            <th className="w-16 px-2 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const { product: p, analysis: a } = r;
            return (
              <tr
                key={p.id}
                onClick={() => navigate(`/products/${encodeURIComponent(p.id)}`)}
                className={cn("cursor-pointer border-b border-border/70 last:border-0 hover:bg-accent/50", a.excluded && "opacity-55")}
              >
                {selectable && (
                  <td className="pl-3 py-2" onClick={(e) => e.stopPropagation()}>
                    <Checkbox checked={!!selectedIds?.has(p.id)} onCheckedChange={() => onToggleSelect?.(p.id)} aria-label={`Select ${p.title}`} />
                  </td>
                )}
                <td className="px-3 py-2 text-xs text-muted-foreground tabular">{startRank + i}</td>
                <td className="max-w-[320px] px-2 py-2">
                  <div className="flex items-center gap-2.5">
                    <ProductImage product={p} className="size-9 shrink-0 rounded" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {a.highPriority && <Flame className="size-3.5 shrink-0 text-warning" />}
                        {a.flagged && !a.highPriority && <Sparkles className="size-3.5 shrink-0 text-info" />}
                        <p className="truncate font-medium" title={p.title}>
                          {p.title}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs text-muted-foreground">{[p.brand, p.category, p.size].filter(Boolean).join(" · ")}</p>
                        {p.source === "demo" && <SourceBadge product={p} />}
                        {a.excludedReason && <span className="text-[10px] text-warning">{a.excludedReason}</span>}
                      </div>
                    </div>
                  </div>
                </td>
                <td className="px-2 py-1.5">
                  <div className="flex justify-center">
                    <ScoreRing value={a.opportunity.value} confidence={a.opportunity.confidence} size={34} />
                  </div>
                </td>
                <td className="px-2 py-2 text-right">
                  <Money value={p.price} />
                </td>
                <td className="px-2 py-2 text-right text-muted-foreground">
                  <Money value={a.resale.value} estimated />
                </td>
                <td className="px-2 py-2 text-right font-medium">
                  <Money value={a.profit.netProfit} signed />
                </td>
                <td className="px-2 py-2 text-right tabular">{formatPct(a.profit.margin)}</td>
                <td className="px-2 py-2 text-right">
                  <ScoreCell value={a.scores.sellingLikelihood.value} confidence={a.scores.sellingLikelihood.confidence} />
                </td>
                <td className="px-2 py-2 text-right">
                  <ScoreCell value={a.scores.demand.value} confidence={a.scores.demand.confidence} />
                </td>
                <td className="px-2 py-2 text-right">
                  <ScoreCell value={a.scores.competition.value} confidence={a.scores.competition.confidence} />
                </td>
                <td className="px-2 py-2 text-right tabular text-muted-foreground">{formatNumber(a.demandSignals.favourites.value)}</td>
                <td className="px-2 py-2 text-right tabular text-muted-foreground">
                  {a.listingAgeHours.value != null ? formatHours(a.listingAgeHours.value) : <span title="Listing date unknown">—</span>}
                </td>
                <td className="px-2 py-2 text-right tabular text-muted-foreground">{formatPct(a.opportunity.confidence)}</td>
                <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end">
                    <OpenListingLink url={p.url} />
                    <SaveMenu productId={p.id} saved={r.saved} />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
