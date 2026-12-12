import * as React from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Bookmark, BookmarkCheck, Check, ExternalLink, FlaskConical, ImageOff, Plus } from "lucide-react";
import type { Product, SavedProduct, SavedStatus } from "@/types";
import { SAVED_STATUS_LABELS } from "@/types";
import { cn } from "@/lib/utils";
import { db } from "@/database/db";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Tooltip } from "@/components/ui/tooltip";
import { saveProduct, toggleWatchlist, unsaveProduct } from "@/services/saved/savedService";

export function ProductImage({ product, className, index = 0 }: { product: Pick<Product, "images" | "title">; className?: string; index?: number }) {
  const [failed, setFailed] = React.useState(false);
  const src = product.images[index];
  if (!src || failed) {
    return (
      <div className={cn("flex items-center justify-center bg-muted text-muted-foreground/60", className)}>
        <ImageOff className="size-5" />
      </div>
    );
  }
  return <img src={src} alt={product.title} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={cn("object-cover bg-muted", className)} />;
}

export function SourceBadge({ product }: { product: Pick<Product, "source" | "sourceLabel"> }) {
  if (product.source === "demo")
    return (
      <Tooltip content="Synthetic demo data: not a real listing.">
        <Badge variant="warning">
          <FlaskConical /> DEMO
        </Badge>
      </Tooltip>
    );
  const label = { "import-json": "JSON import", "import-csv": "CSV import", feed: "Feed", manual: "Manual", extension: "Captured" }[product.source] ?? product.source;
  return (
    <Tooltip content={product.sourceLabel ? `Source: ${product.sourceLabel}` : undefined}>
      <Badge variant="outline">{label}</Badge>
    </Tooltip>
  );
}

/** Small icon link that opens the listing on its marketplace in a new tab. */
export function OpenListingLink({ url, className }: { url?: string; className?: string }) {
  if (!url) return null;
  return (
    <Tooltip content="Open on Vinted">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        aria-label="Open listing on Vinted"
        className={cn("inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50", className)}
      >
        <ExternalLink className="size-3.5" />
      </a>
    </Tooltip>
  );
}

export const STATUS_TONE: Record<SavedStatus, "default" | "positive" | "info" | "warning" | "negative" | "outline"> = {
  new: "info",
  watching: "default",
  purchased: "warning",
  sold: "positive",
  ignored: "outline",
  unavailable: "negative",
};

export function SavedStatusBadge({ status }: { status: SavedStatus }) {
  return <Badge variant={STATUS_TONE[status]}>{SAVED_STATUS_LABELS[status]}</Badge>;
}

/** Save / status / watchlist menu for a product. */
export function SaveMenu({ productId, saved, size = "icon-sm" }: { productId: string; saved?: SavedProduct; size?: "icon-sm" | "sm" }) {
  const watchlists = useLiveQuery(() => db.watchlists.orderBy("createdAt").toArray(), [], []);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={saved ? "secondary" : "ghost"} size={size} onClick={(e) => e.stopPropagation()} aria-label="Save product">
          {saved ? <BookmarkCheck className="text-primary" /> : <Bookmark />}
          {size === "sm" && (saved ? SAVED_STATUS_LABELS[saved.status] : "Save")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>Status</DropdownMenuLabel>
        {(Object.keys(SAVED_STATUS_LABELS) as SavedStatus[]).map((s) => (
          <DropdownMenuItem key={s} onSelect={() => void saveProduct(productId, s)}>
            <span className="w-4">{saved?.status === s && <Check className="text-primary" />}</span>
            {SAVED_STATUS_LABELS[s]}
          </DropdownMenuItem>
        ))}
        {watchlists.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Watchlists</DropdownMenuLabel>
            {watchlists.map((w) => (
              <DropdownMenuItem key={w.id} onSelect={(e) => {
                e.preventDefault();
                void toggleWatchlist(productId, w.id);
              }}>
                <span className="w-4">{saved?.watchlistIds.includes(w.id) && <Check className="text-primary" />}</span>
                <span className="size-2 rounded-full" style={{ background: w.colour }} />
                {w.name}
              </DropdownMenuItem>
            ))}
          </>
        )}
        {saved && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void unsaveProduct(productId)} className="text-negative">
              Remove from saved
            </DropdownMenuItem>
          </>
        )}
        {!saved && watchlists.length === 0 && (
          <>
            <DropdownMenuSeparator />
            <div className="flex items-center gap-1.5 px-2 py-1.5 text-[11px] text-muted-foreground">
              <Plus className="size-3" /> Create watchlists in Saved Products
            </div>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
