import { useState } from "react";
import { Copy, ExternalLink, Scale, Trash2, X } from "lucide-react";
import type { Product } from "@/types";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { ConfirmDialog, useToast } from "@/components/ui/feedback";
import { deleteProducts } from "@/services/backup/backup";
import { scanner } from "@/services/scanner/scanner";
import { openListings } from "@/services/extension/openListings";
import { isVintedItemUrl } from "@/services/extension/vinted";
import { usePriceCheck } from "@/components/extension/FindOnVinted";

/** Actions for the ticked listings: open on Vinted, price check, copy links, delete. */
export function SelectionBar({ products, onClear }: { products: Product[]; onClear: () => void }) {
  const toast = useToast();
  const priceCheck = usePriceCheck();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const urls = products.map((p) => p.url);
  const linkable = urls.filter(isVintedItemUrl).length;
  if (products.length === 0) return null;

  const openSelected = async () => {
    const res = await openListings(urls);
    if (res.requested === 0) {
      toast({ tone: "error", title: "No Vinted links", body: "None of the selected listings has a Vinted link (demo data and imports without a URL have none)." });
      return;
    }
    const skipped = res.withoutLink > 0 ? ` ${res.withoutLink} selected listing(s) have no link.` : "";
    toast({
      tone: "success",
      title: `Opening ${res.requested} listing${res.requested === 1 ? "" : "s"} on Vinted`,
      body: res.viaExtension ? `Opened by the browser extension.${skipped}` : `If only one tab opened, allow pop-ups for this site (or install the browser extension).${skipped}`,
    });
  };
  const copySelected = async () => {
    const links = urls.filter(isVintedItemUrl);
    try {
      await navigator.clipboard.writeText(links.join("\n"));
      toast({ tone: "success", title: `Copied ${links.length} link${links.length === 1 ? "" : "s"}` });
    } catch {
      toast({ tone: "error", title: "Could not copy to the clipboard" });
    }
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
        <span className="font-medium tabular">{products.length} selected</span>
        <span className="text-muted-foreground tabular">· {linkable} with a Vinted link</span>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="xs" disabled={linkable === 0} onClick={() => void openSelected()}>
            <ExternalLink /> Open on Vinted
          </Button>
          <Tooltip content={priceCheck.blocked ?? "Search Vinted for each selected title (max 10) so similar listings set its resale price"}>
            <span>
              <Button size="xs" variant="outline" disabled={!!priceCheck.blocked} onClick={() => void priceCheck.run(products)}>
                <Scale /> Price check{products.length > 10 ? " (first 10)" : ""}
              </Button>
            </span>
          </Tooltip>
          <Button size="xs" variant="outline" disabled={linkable === 0} onClick={() => void copySelected()}>
            <Copy /> Copy links
          </Button>
          <Button size="xs" variant="outline" className="text-negative" onClick={() => setConfirmDelete(true)}>
            <Trash2 /> Delete
          </Button>
          <Button size="xs" variant="ghost" onClick={onClear}>
            <X /> Clear
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${products.length} listing${products.length === 1 ? "" : "s"}?`}
        description={
          <span>
            Removes the selected listings and everything stored about them (price and favourite history, notes and saved status). If you capture one again later it comes
            back as a new listing without its old history. This cannot be undone.
          </span>
        }
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const n = await deleteProducts(products.map((p) => p.id));
          onClear();
          scanner.requestAnalysis("settings", 100);
          toast({ tone: "success", title: `Deleted ${n} listing${n === 1 ? "" : "s"}` });
        }}
      />
    </>
  );
}
