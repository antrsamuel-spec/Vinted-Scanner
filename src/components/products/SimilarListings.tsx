import { Link } from "react-router-dom";
import { ExternalLink, Scale } from "lucide-react";
import type { Product, ProductAnalysis } from "@/types";
import { useSettings } from "@/hooks/useSettings";
import { buildPriceCheckUrl } from "@/services/extension/vinted";
import { formatMoney, formatPct } from "@/utils/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { usePriceCheck } from "@/components/extension/FindOnVinted";
import { Money } from "./score";

/** Listings with the same or a similar title, which set the resale price (median + markup). */
export function SimilarListingsCard({ product, analysis }: { product: Product; analysis: ProductAnalysis }) {
  const { settings } = useSettings();
  const priceCheck = usePriceCheck();
  const ps = settings.profit;
  const r = analysis.resale;
  const matches = r.similar ?? [];
  const used = r.basis === "similar-titles";
  const markupPct = Math.round((ps.similarMarkup ?? 0.1) * 100);
  const searchUrl = settings.general.vintedDomain ? buildPriceCheckUrl(settings.general.vintedDomain, product) : null;

  if (ps.resaleMethod === "comparables") return null;

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle>Similar listings</CardTitle>
          <CardDescription>
            Listings in your data with the same or a similar title (at least {formatPct(ps.titleSimilarity ?? 0.7)} word match, same brand). The resale price is their median
            price + {markupPct}%.
          </CardDescription>
        </div>
        <div className="flex shrink-0 gap-1">
          {searchUrl && (
            <Button asChild size="sm" variant="ghost">
              <a href={searchUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Search
              </a>
            </Button>
          )}
          <Tooltip content={priceCheck.blocked ?? "Search Vinted for this title through the extension; similar listings found are added here."}>
            <span>
              <Button size="sm" variant="secondary" disabled={!!priceCheck.blocked} onClick={() => void priceCheck.run([product])}>
                <Scale /> Price check on Vinted
              </Button>
            </span>
          </Tooltip>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {used && r.similarMedian != null ? (
          <div className="grid grid-cols-3 gap-2">
            {[
              ["Similar listings", String(r.sampleSize)],
              ["Median price", formatMoney(r.similarMedian)],
              [`Resale (+${markupPct}%)`, formatMoney(r.value)],
            ].map(([label, v]) => (
              <div key={label} className="rounded-md border border-border p-2">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
                <p className="mt-0.5 text-sm font-medium tabular">{v}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {matches.length === 0 ? "No listings with a similar title in your data yet." : `Only ${matches.length} similar listing${matches.length === 1 ? "" : "s"} found;`}{" "}
            {ps.minComparables} are needed for this method{r.basis === "user-override" ? " (your own resale estimate is used anyway)" : ", so the resale price falls back to category comparables"}. Run a price
            check to find the same item on Vinted.
          </p>
        )}
        {matches.length > 0 && (
          <div className="flex flex-col">
            {matches.map((m) => (
              <Link key={m.id} to={`/products/${encodeURIComponent(m.id)}`} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-accent/60">
                <span className="min-w-0 flex-1 truncate text-xs">{m.title}</span>
                <span className="text-[11px] text-muted-foreground tabular">{formatPct(m.similarity)} match</span>
                <span className="w-16 text-right text-xs font-medium">
                  <Money value={m.price} />
                </span>
              </Link>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
