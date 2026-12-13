import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, LayoutGrid, List, Play, RotateCcw, Search as SearchIcon, Square, TriangleAlert } from "lucide-react";
import { useRows, type Row } from "@/hooks/useProducts";
import { useSettings } from "@/hooks/useSettings";
import { useExtension } from "@/hooks/useExtension";
import { useLocalState } from "@/hooks/useLocalState";
import { extensionBridge } from "@/services/extension/bridge";
import { MAX_PAGES_PER_RUN, planQueryPages, splitQueries } from "@/services/extension/vinted";
import {
  DEAL_PRESETS,
  DEAL_SORT_LABELS,
  DEFAULT_DEAL_FILTERS,
  NUMERIC_KEYS,
  applyDealFilters,
  searchLabel,
  sortDeals,
  type DealFilters,
  type DealSort,
} from "@/services/search/dealFilters";
import { normalizeKey } from "@/utils/text";
import { formatAgo, formatNumber } from "@/utils/format";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NumberInput } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/select";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Progress, Spinner } from "@/components/ui/misc";
import { useToast } from "@/components/ui/feedback";
import { Tooltip } from "@/components/ui/tooltip";
import { ProductTable } from "@/components/products/ProductTable";
import { ProductCard } from "@/components/products/ProductCard";
import { ClearCapturedButton, ExtensionStatusBadge, VintedDomainSelect } from "@/components/extension/FindOnVinted";
import { SelectionBar } from "@/components/search/SelectionBar";

interface SearchPrefs {
  query: string;
  priceMin?: number;
  priceMax?: number;
  pages: number;
  sort: DealSort;
  view: "table" | "cards";
}

const PAGE_SIZE = 40;

export default function SearchPage() {
  const { settings } = useSettings();
  const ext = useExtension();
  const toast = useToast();
  const { rows, loading } = useRows();
  const [prefs, setPrefs] = useLocalState<SearchPrefs>("search.prefs", { query: "", pages: 3, sort: "deal", view: "table" });
  const [filters, setFilters] = useLocalState<DealFilters>("search.filters", DEFAULT_DEAL_FILTERS);
  const [within, setWithin] = useState("");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());

  const domain = settings.general.vintedDomain;
  const oldExtension = !!ext.version && /^1\.0\./.test(ext.version);
  const maxTotal = oldExtension ? 10 : MAX_PAGES_PER_RUN;
  const planned = domain ? planQueryPages(domain, { text: prefs.query, priceMin: prefs.priceMin, priceMax: prefs.priceMax }, prefs.pages, maxTotal) : [];
  const queryCount = splitQueries(prefs.query).length;
  const truncated = queryCount * prefs.pages > planned.length && planned.length > 0;
  const run = ext.run;
  const running = !!run?.active;

  const blocker = !ext.installed ? (
    <>
      Install the Vinted Scout browser extension to search Vinted from here.{" "}
      <Link to="/data#extension" className="text-primary hover:underline">
        Setup steps
      </Link>
    </>
  ) : !domain ? (
    "Choose your Vinted site."
  ) : queryCount === 0 ? (
    "Type what you're looking for."
  ) : null;

  const set = (patch: Partial<DealFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(0);
  };

  const startSearch = async () => {
    if (blocker || planned.length === 0) return;
    const res = await extensionBridge.runSearches(planned.map((s) => ({ url: s.url, label: s.label })));
    if (res.error) {
      toast({ tone: "error", title: "Could not start the search", body: res.error });
      return;
    }
    const queries = splitQueries(prefs.query);
    set({ scope: queries.length === 1 ? searchLabel(queries[0]) : "all" });
  };

  // Captured searches, for the scope selector.
  const scopes = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) if (r.product.category?.startsWith("Search: ") && !r.analysis.excluded) m.set(r.product.category, (m.get(r.product.category) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const result = useMemo(() => {
    let list = applyDealFilters(rows, filters);
    const q = normalizeKey(within);
    if (q) list = list.filter((r) => normalizeKey(`${r.product.title} ${r.product.brand ?? ""} ${r.product.size ?? ""}`)?.includes(q));
    return sortDeals(list, prefs.sort);
  }, [rows, filters, within, prefs.sort]);

  const top = result.filter((r) => (r.deal.value ?? 0) >= 80).length;
  const profit10 = result.filter((r) => (r.analysis.profit.netProfit ?? -1) >= 10).length;
  const pages = Math.max(1, Math.ceil(result.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const visible: Row[] = result.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  const activeCount = NUMERIC_KEYS.filter((k) => filters[k] != null).length + (filters.excludeWords.trim() ? 1 : 0);

  const toggleOne = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const toggleMany = (ids: string[], on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });
  const selectedProducts = rows.filter((r) => selected.has(r.product.id)).map((r) => r.product);

  return (
    <div className="flex flex-col gap-4">
      {/* Search bar */}
      <Card>
        <CardContent className="flex flex-col gap-3 pt-5">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void startSearch();
            }}
          >
            <Field label="Search Vinted for" className="min-w-64 flex-[3]">
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={prefs.query}
                  onChange={(e) => setPrefs((p) => ({ ...p, query: e.target.value }))}
                  placeholder="levis 501, carhartt jacket, nike air force 1"
                  className="pl-8"
                  aria-label="Search text"
                />
              </div>
            </Field>
            <Field label="Price from" className="w-28">
              <NumberInput value={prefs.priceMin} onValueChange={(v) => setPrefs((p) => ({ ...p, priceMin: v }))} suffix={settings.general.currency} placeholder="any" />
            </Field>
            <Field label="Price to" className="w-28">
              <NumberInput value={prefs.priceMax} onValueChange={(v) => setPrefs((p) => ({ ...p, priceMax: v }))} suffix={settings.general.currency} placeholder="any" />
            </Field>
            <Field label="Result pages" className="w-36">
              <SimpleSelect
                value={String(prefs.pages)}
                onValueChange={(v) => setPrefs((p) => ({ ...p, pages: Number(v) }))}
                options={[1, 2, 3, 5].map((n) => ({ value: String(n), label: `${n} per search` }))}
                disabled={running}
              />
            </Field>
            {running ? (
              <Button type="button" variant="secondary" onClick={() => void extensionBridge.cancelRun()}>
                <Square /> Stop
              </Button>
            ) : (
              <Button type="submit" disabled={!!blocker}>
                <Play /> Search Vinted{planned.length > 0 ? ` (${planned.length} page${planned.length === 1 ? "" : "s"})` : ""}
              </Button>
            )}
          </form>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <VintedDomainSelect className="h-8 w-56" />
            <ExtensionStatusBadge />
            <span className="ml-auto" />
            <ClearCapturedButton />
          </div>

          {running && run && (
            <div className="flex flex-col gap-1.5 rounded-md border border-border bg-subtle p-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Spinner className="size-3.5" />
                <span>
                  Page {Math.min(run.done + 1, run.total)} of {run.total}
                  {run.current ? `: ${run.current}` : ""} · {run.captured} listings captured
                </span>
              </div>
              <Progress value={(run.done / Math.max(1, run.total)) * 100} />
            </div>
          )}
          {!running && run?.finishedAt && (
            <p className="text-xs text-muted-foreground">
              Last search {formatAgo(run.finishedAt)}: {run.done} of {run.total} pages{run.cancelled ? " (stopped)" : ""}, {run.captured} listings captured.
            </p>
          )}
          {blocker && (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
              <span>{blocker}</span>
            </p>
          )}
          {!blocker && truncated && (
            <p className="text-xs text-muted-foreground">
              Limited to {maxTotal} pages per search run
              {oldExtension ? " by your extension version (reload the updated extension in your browser to allow 30)" : ""}; later pages of some searches are left out.
            </p>
          )}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Opens each results page on Vinted in a background tab, captures the listings, then closes it. Separate several searches with commas. Vinted only gets the text and
            price range; every filter below is applied here.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[270px_minmax(0,1fr)]">
        {/* Filters Vinted doesn't have */}
        <aside className="flex flex-col gap-3">
          <Card>
            <CardContent className="flex flex-col gap-3 pt-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Filters Vinted doesn't have</p>
                {activeCount > 0 && (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() => set({ ...Object.fromEntries(NUMERIC_KEYS.map((k) => [k, undefined])), excludeWords: "" })}
                  >
                    <RotateCcw /> Reset
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEAL_PRESETS.map((p) => (
                  <Tooltip key={p.label} content={p.hint}>
                    <button
                      type="button"
                      onClick={() => set({ ...Object.fromEntries(NUMERIC_KEYS.map((k) => [k, undefined])), ...p.patch })}
                      className="rounded-full border border-border px-2.5 py-1 text-[11px] font-medium hover:border-primary/50 hover:text-primary"
                    >
                      {p.label}
                    </button>
                  </Tooltip>
                ))}
              </div>

              <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Profit</p>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Min. net profit">
                  <NumberInput value={filters.minProfit} onValueChange={(v) => set({ minProfit: v })} suffix="€" placeholder="any" />
                </Field>
                <Field label="Max. net profit">
                  <NumberInput value={filters.maxProfit} onValueChange={(v) => set({ maxProfit: v })} suffix="€" placeholder="any" />
                </Field>
                <Field label="Below similar by">
                  <NumberInput value={filters.minDiscount} onValueChange={(v) => set({ minDiscount: v })} suffix="%" placeholder="any" />
                </Field>
                <Field label="Min. deal score">
                  <NumberInput value={filters.minDeal} onValueChange={(v) => set({ minDeal: v })} suffix="/100" placeholder="any" />
                </Field>
              </div>

              <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Demand</p>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Min. favourites">
                  <NumberInput value={filters.minFavourites} onValueChange={(v) => set({ minFavourites: v })} placeholder="any" />
                </Field>
                <Field label="Gained in 24 h">
                  <NumberInput value={filters.minFavGain24h} onValueChange={(v) => set({ minFavGain24h: v })} placeholder="any" />
                </Field>
                <Field label="Favourites / day">
                  <NumberInput value={filters.minFavPerDay} onValueChange={(v) => set({ minFavPerDay: v })} placeholder="any" />
                </Field>
                <Field label="Selling likelihood">
                  <NumberInput value={filters.minSelling} onValueChange={(v) => set({ minSelling: v })} suffix="/100" placeholder="any" />
                </Field>
              </div>

              <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Freshness</p>
              <Field label="Listed within">
                <NumberInput value={filters.maxAgeHours} onValueChange={(v) => set({ maxAgeHours: v })} suffix="hours" placeholder="any" />
              </Field>

              <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Clean-up</p>
              <Field label="Exclude words" hint="Comma-separated, matched in title and description.">
                <Input value={filters.excludeWords} onChange={(e) => set({ excludeWords: e.target.value })} placeholder="kids, bundle, w28" />
              </Field>
              {(
                [
                  ["hideDamaged", "Hide damaged (stain, hole, defekt…)"],
                  ["hideReplicas", "Hide replicas & fakes"],
                  ["onlyWithEstimate", "Only listings with a resale estimate"],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="flex items-center justify-between gap-2 text-xs">
                  {label}
                  <Switch checked={filters[k]} onCheckedChange={(v) => set({ [k]: v })} />
                </label>
              ))}
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                A listing whose value is unknown doesn't pass a minimum on it. Favourite growth needs the same listing to be captured twice, so search again later.
              </p>
            </CardContent>
          </Card>
        </aside>

        {/* Results */}
        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SimpleSelect
              value={filters.scope}
              onValueChange={(v) => set({ scope: v })}
              options={[
                { value: "all", label: "All captured listings" },
                ...scopes.map(([label, n]) => ({ value: label, label: `${label.replace(/^Search: /, "“")}” (${n})` })),
                ...(filters.scope !== "all" && !scopes.some(([l]) => l === filters.scope) ? [{ value: filters.scope, label: `${filters.scope.replace(/^Search: /, "“")}” (0)` }] : []),
              ]}
              className="w-60"
            />
            <div className="relative min-w-40 flex-1 sm:max-w-xs">
              <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={within} onChange={(e) => (setWithin(e.target.value), setPage(0))} placeholder="Filter results by title…" className="pl-8" />
            </div>
            <SimpleSelect<DealSort>
              value={prefs.sort}
              onValueChange={(v) => (setPrefs((p) => ({ ...p, sort: v })), setPage(0))}
              options={(Object.keys(DEAL_SORT_LABELS) as DealSort[]).map((k) => ({ value: k, label: DEAL_SORT_LABELS[k] }))}
              className="w-52"
            />
            <div className="ml-auto flex items-center gap-1 rounded-md border border-border p-0.5">
              <Button size="xs" variant={prefs.view === "table" ? "secondary" : "ghost"} onClick={() => setPrefs((p) => ({ ...p, view: "table" }))} aria-label="Table view">
                <List />
              </Button>
              <Button size="xs" variant={prefs.view === "cards" ? "secondary" : "ghost"} onClick={() => setPrefs((p) => ({ ...p, view: "cards" }))} aria-label="Card view">
                <LayoutGrid />
              </Button>
            </div>
          </div>

          <p className="text-xs text-muted-foreground tabular">
            {formatNumber(result.length)} listing{result.length === 1 ? "" : "s"} · {formatNumber(profit10)} with €10+ net profit · {formatNumber(top)} top deals (80+) · sorted by{" "}
            {DEAL_SORT_LABELS[prefs.sort].toLowerCase()}
          </p>

          <SelectionBar products={selectedProducts} onClear={() => setSelected(new Set())} />

          {loading ? (
            <div className="flex h-40 items-center justify-center">
              <Spinner />
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
              {rows.length === 0 ? (
                <>Nothing captured yet. Type a search above and click Search Vinted.</>
              ) : (
                <>
                  No listings match these filters.{" "}
                  {activeCount > 0 && (
                    <button className="text-primary hover:underline" onClick={() => set({ ...Object.fromEntries(NUMERIC_KEYS.map((k) => [k, undefined])), excludeWords: "" })}>
                      Reset filters
                    </button>
                  )}
                </>
              )}
            </div>
          ) : prefs.view === "table" ? (
            <ProductTable rows={visible} startRank={current * PAGE_SIZE + 1} selectedIds={selected} onToggleSelect={toggleOne} onToggleAll={toggleMany} />
          ) : (
            <div className={cn("grid gap-3 sm:grid-cols-2 2xl:grid-cols-3")}>
              {visible.map((r, i) => (
                <ProductCard key={r.product.id} row={r} rank={current * PAGE_SIZE + i + 1} selected={selected.has(r.product.id)} onToggleSelect={() => toggleOne(r.product.id)} />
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
        </section>
      </div>
    </div>
  );
}
