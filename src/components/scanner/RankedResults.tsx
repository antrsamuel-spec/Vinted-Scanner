import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ChevronLeft, ChevronRight, Copy, ExternalLink, Scale, Trash2, LayoutGrid, List, Search, SlidersHorizontal, X } from "lucide-react";
import type { Row } from "@/hooks/useProducts";
import type { SortMode } from "@/types";
import { db } from "@/database/db";
import { useSettings } from "@/hooks/useSettings";
import { useLocalState } from "@/hooks/useLocalState";
import { SORT_LABELS, passesRankFilters, sortRows, type RankFilters } from "@/services/ranking/sort";
import { reweight } from "@/services/analysis/engine";
import { normalizeKey } from "@/utils/text";
import { Button } from "@/components/ui/button";
import { Input, NumberInput } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { ProductCard } from "@/components/products/ProductCard";
import { ProductTable } from "@/components/products/ProductTable";
import { cn } from "@/lib/utils";
import { ConfirmDialog, useToast } from "@/components/ui/feedback";
import { deleteProducts } from "@/services/backup/backup";
import { scanner } from "@/services/scanner/scanner";
import { openListings } from "@/services/extension/openListings";
import { isVintedItemUrl } from "@/services/extension/vinted";
import { usePriceCheck } from "@/components/extension/FindOnVinted";
import { Tooltip } from "@/components/ui/tooltip";

interface ViewPrefs {
  view: "cards" | "table";
  filters: RankFilters;
  showExcluded: boolean;
  onlyFlagged: boolean;
}

export function RankedResults({
  rows,
  storageKey,
  defaultView = "table",
  pageSize = 30,
  showProfileFilter = true,
  compact,
}: {
  rows: Row[];
  storageKey: string;
  defaultView?: "cards" | "table";
  pageSize?: number;
  showProfileFilter?: boolean;
  compact?: boolean;
}) {
  const { settings } = useSettings();
  const [prefs, setPrefs] = useLocalState<ViewPrefs>(`results.${storageKey}`, { view: defaultView, filters: {}, showExcluded: false, onlyFlagged: false });
  const [sort, setSort] = useState<SortMode | null>(null);
  const [profileId, setProfileId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const toast = useToast();
  const priceCheck = usePriceCheck();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const profiles = useLiveQuery(() => db.profiles.orderBy("createdAt").toArray(), [], []);
  const activeProfile = profiles.find((p) => p.id === profileId);
  const sortMode: SortMode = sort ?? activeProfile?.sortMode ?? settings.ranking.defaultSort;

  const result = useMemo(() => {
    const q = normalizeKey(query);
    let list = rows;
    if (!prefs.showExcluded) list = list.filter((r) => !r.analysis.excluded);
    if (prefs.onlyFlagged) list = list.filter((r) => r.analysis.flagged || r.analysis.highPriority);
    if (profileId !== "all") list = list.filter((r) => r.analysis.matchedProfileIds.includes(profileId));
    if (activeProfile?.weightsOverride) {
      const w = activeProfile.weightsOverride;
      list = list.map((r) => ({ ...r, analysis: reweight(r.analysis, w, settings) }));
    }
    if (q) list = list.filter((r) => normalizeKey([r.product.title, r.product.brand, r.product.category, r.product.size].join(" "))?.includes(q));
    const minFilters: RankFilters = {
      ...prefs.filters,
      minSellingLikelihood: Math.max(prefs.filters.minSellingLikelihood ?? 0, settings.ranking.minSellingLikelihood) || undefined,
      minConfidence: Math.max(prefs.filters.minConfidence ?? 0, settings.ranking.minConfidence) || undefined,
    };
    list = list.filter((r) => passesRankFilters(r, minFilters));
    return sortRows(list, sortMode);
  }, [rows, prefs, profileId, activeProfile, query, sortMode, settings]);

  const pages = Math.max(1, Math.ceil(result.length / pageSize));
  const current = Math.min(page, pages - 1);
  const visible = result.slice(current * pageSize, current * pageSize + pageSize);
  const activeFilterCount = Object.values(prefs.filters).filter((v) => v != null && v > 0).length + (prefs.onlyFlagged ? 1 : 0) + (prefs.showExcluded ? 1 : 0);
  const toggleOne = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleMany = (ids: string[], select: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      for (const id of ids) {
        if (select) n.add(id);
        else n.delete(id);
      }
      return n;
    });
  const selectedRows = rows.filter((r) => selected.has(r.product.id));
  const selectedUrls = selectedRows.map((r) => r.product.url);
  const linkable = selectedUrls.filter(isVintedItemUrl).length;

  const openSelected = async () => {
    const res = await openListings(selectedUrls);
    if (res.requested === 0) {
      toast({ tone: "error", title: "No Vinted links", body: "None of the selected products has a Vinted listing link (demo data and imports without a URL have none)." });
      return;
    }
    const skipped = res.withoutLink > 0 ? ` ${res.withoutLink} selected product(s) have no link.` : "";
    toast({
      tone: "success",
      title: `Opening ${res.requested} listing${res.requested === 1 ? "" : "s"} on Vinted`,
      body: res.viaExtension
        ? `Opened by the browser extension.${skipped}`
        : `If only one tab opened, allow pop-ups for this site (or install the browser extension).${skipped}`,
    });
  };
  const copySelected = async () => {
    const links = selectedUrls.filter(isVintedItemUrl);
    try {
      await navigator.clipboard.writeText(links.join("\n"));
      toast({ tone: "success", title: `Copied ${links.length} link${links.length === 1 ? "" : "s"}` });
    } catch {
      toast({ tone: "error", title: "Could not copy to the clipboard" });
    }
  };

  const setFilter = (k: keyof RankFilters, v: number | undefined) => setPrefs((p) => ({ ...p, filters: { ...p.filters, [k]: v } }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => (setQuery(e.target.value), setPage(0))} placeholder="Search title, brand, category…" className="pl-8" />
        </div>
        <SimpleSelect<SortMode>
          value={sortMode}
          onValueChange={(v) => (setSort(v), setPage(0))}
          options={(Object.keys(SORT_LABELS) as SortMode[]).map((k) => ({ value: k, label: SORT_LABELS[k] }))}
          className="w-[220px]"
        />
        {showProfileFilter && (
          <SimpleSelect
            value={profileId}
            onValueChange={(v) => (setProfileId(v), setPage(0))}
            options={[{ value: "all", label: "All profiles" }, ...profiles.map((p) => ({ value: p.id, label: `${p.name}${p.active ? "" : " (inactive)"}` }))]}
            className="w-[180px]"
          />
        )}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="default">
              <SlidersHorizontal /> Filters
              {activeFilterCount > 0 && <Badge variant="solid">{activeFilterCount}</Badge>}
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-80">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Min. opportunity">
                <NumberInput value={prefs.filters.minOpportunity} onValueChange={(v) => setFilter("minOpportunity", v)} placeholder="0" suffix="/100" />
              </Field>
              <Field label="Min. selling likelihood">
                <NumberInput value={prefs.filters.minSellingLikelihood} onValueChange={(v) => setFilter("minSellingLikelihood", v)} placeholder="0" suffix="/100" />
              </Field>
              <Field label="Min. net profit">
                <NumberInput value={prefs.filters.minNetProfit} onValueChange={(v) => setFilter("minNetProfit", v)} placeholder="0" suffix={settings.general.currency} />
              </Field>
              <Field label="Min. demand">
                <NumberInput value={prefs.filters.minDemand} onValueChange={(v) => setFilter("minDemand", v)} placeholder="0" suffix="/100" />
              </Field>
              <Field label="Min. confidence" className="col-span-2">
                <NumberInput value={prefs.filters.minConfidence} onValueChange={(v) => setFilter("minConfidence", v)} placeholder="0" suffix="%" />
              </Field>
            </div>
            <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3 text-xs">
              <label className="flex items-center justify-between gap-2">
                Only rule-flagged / high priority
                <Switch checked={prefs.onlyFlagged} onCheckedChange={(v) => setPrefs((p) => ({ ...p, onlyFlagged: v }))} />
              </label>
              <label className="flex items-center justify-between gap-2">
                Include excluded (sold, duplicates, ignored)
                <Switch checked={prefs.showExcluded} onCheckedChange={(v) => setPrefs((p) => ({ ...p, showExcluded: v }))} />
              </label>
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground">A product whose metric is unavailable does not pass a minimum on that metric. Global minimums from Settings also apply.</p>
            {activeFilterCount > 0 && (
              <Button variant="ghost" size="xs" className="mt-2" onClick={() => setPrefs((p) => ({ ...p, filters: {}, onlyFlagged: false, showExcluded: false }))}>
                <X /> Reset filters
              </Button>
            )}
          </PopoverContent>
        </Popover>
        <div className="ml-auto flex items-center gap-1 rounded-md border border-border p-0.5">
          <Button size="xs" variant={prefs.view === "table" ? "secondary" : "ghost"} className={cn(prefs.view === "table" && "border-transparent")} onClick={() => setPrefs((p) => ({ ...p, view: "table" }))} aria-label="Table view">
            <List />
          </Button>
          <Button size="xs" variant={prefs.view === "cards" ? "secondary" : "ghost"} className={cn(prefs.view === "cards" && "border-transparent")} onClick={() => setPrefs((p) => ({ ...p, view: "cards" }))} aria-label="Card view">
            <LayoutGrid />
          </Button>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
          <span className="font-medium tabular">{selected.size} selected</span>
          <span className="text-muted-foreground tabular">· {linkable} with a Vinted link</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="xs" disabled={linkable === 0} onClick={() => void openSelected()}>
              <ExternalLink /> Open on Vinted
            </Button>
            <Tooltip content={priceCheck.blocked ?? "Search Vinted for each selected title (max 10) so similar listings set its resale price"}>
              <span>
                <Button size="xs" variant="outline" disabled={!!priceCheck.blocked} onClick={() => void priceCheck.run(selectedRows.map((r) => r.product))}>
                  <Scale /> Price check{selected.size > 10 ? " (first 10)" : ""}
                </Button>
              </span>
            </Tooltip>
            <Button size="xs" variant="outline" disabled={linkable === 0} onClick={() => void copySelected()}>
              <Copy /> Copy links
            </Button>
            <Button size="xs" variant="outline" className="text-negative" onClick={() => setConfirmDelete(true)}>
              <Trash2 /> Delete
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setSelected(new Set())}>
              <X /> Clear
            </Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete ${selected.size} listing${selected.size === 1 ? "" : "s"}?`}
        description={
          <span>
            Removes the selected listings and everything stored about them (price and favourite history, scores, notes and saved status). If you capture one again later
            it comes back as a new listing without its old history. This cannot be undone.
          </span>
        }
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          const n = await deleteProducts([...selected]);
          setSelected(new Set());
          scanner.requestAnalysis("settings", 100);
          toast({ tone: "success", title: `Deleted ${n} listing${n === 1 ? "" : "s"}` });
        }}
      />

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="tabular">
          {result.length} of {rows.length} products · sorted by {SORT_LABELS[sortMode].toLowerCase()}
          {activeProfile?.weightsOverride && " · profile weights applied"}
        </span>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">No products match the current filters.</div>
      ) : prefs.view === "table" ? (
        <ProductTable rows={visible} startRank={current * pageSize + 1} selectedIds={selected} onToggleSelect={toggleOne} onToggleAll={toggleMany} />
      ) : (
        <div className={cn("grid gap-3", compact ? "sm:grid-cols-2 2xl:grid-cols-3" : "sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4")}>
          {visible.map((r, i) => (
            <ProductCard key={r.product.id} row={r} rank={current * pageSize + i + 1} selected={selected.has(r.product.id)} onToggleSelect={() => toggleOne(r.product.id)} />
          ))}
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <span className="tabular">
            Page {current + 1} of {pages}
          </span>
          <Button size="icon-sm" variant="outline" disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Previous page">
            <ChevronLeft />
          </Button>
          <Button size="icon-sm" variant="outline" disabled={current >= pages - 1} onClick={() => setPage(current + 1)} aria-label="Next page">
            <ChevronRight />
          </Button>
        </div>
      )}
    </div>
  );
}
