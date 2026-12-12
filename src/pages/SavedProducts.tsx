import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Bookmark, Plus, Trash2, Trophy, Wallet } from "lucide-react";
import type { SavedStatus } from "@/types";
import { SAVED_STATUS_LABELS } from "@/types";
import { db } from "@/database/db";
import { PROFILE_COLOURS } from "@/config/defaults";
import { useRows, type Row } from "@/hooks/useProducts";
import { sortRows } from "@/services/ranking/sort";
import { realizedProfit } from "@/services/profitability/profit";
import { createWatchlist, deleteWatchlist, updateSaved } from "@/services/saved/savedService";
import { formatMoney, formatPct } from "@/utils/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SimpleSelect } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog, EmptyState } from "@/components/ui/feedback";
import { PageHeader, StatCard } from "@/components/dashboard/StatCard";
import { Money, ScoreRing } from "@/components/products/score";
import { ProductCard } from "@/components/products/ProductCard";
import { ProductImage, SaveMenu } from "@/components/products/bits";

type View = "promising" | "all" | SavedStatus;

function SavedTable({ rows }: { rows: Row[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="bg-subtle text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            {["Product", "Status", "Score", "Est. net", "Paid", "Sold for", "Realized", "Notes", ""].map((h) => (
              <th key={h} className="px-3 py-2 text-left font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ product: p, analysis: a, saved }) => {
            const realized = saved ? realizedProfit(saved) : null;
            return (
              <tr key={p.id} className="border-t border-border/70 hover:bg-accent/40">
                <td className="max-w-[280px] px-3 py-2">
                  <Link to={`/products/${encodeURIComponent(p.id)}`} className="flex items-center gap-2.5">
                    <ProductImage product={p} className="size-9 shrink-0 rounded" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium hover:underline">{p.title}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[p.brand, p.size].filter(Boolean).join(" · ")} · listed at {formatMoney(p.price)}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-2">
                  <SimpleSelect<SavedStatus>
                    value={saved?.status}
                    onValueChange={(status) => void updateSaved(p.id, { status })}
                    options={(Object.keys(SAVED_STATUS_LABELS) as SavedStatus[]).map((s) => ({ value: s, label: SAVED_STATUS_LABELS[s] }))}
                    className="h-8 w-40 text-xs"
                  />
                </td>
                <td className="px-3 py-2">
                  <ScoreRing value={a.opportunity.value} confidence={a.opportunity.confidence} size={32} />
                </td>
                <td className="px-3 py-2">
                  <Money value={a.profit.netProfit} signed estimated />
                </td>
                <td className="px-3 py-2">
                  <Money value={saved?.actualPurchasePrice} />
                </td>
                <td className="px-3 py-2">
                  <Money value={saved?.actualSalePrice} />
                </td>
                <td className="px-3 py-2 font-medium">
                  <Money value={realized} signed />
                </td>
                <td className="max-w-[200px] truncate px-3 py-2 text-xs text-muted-foreground" title={saved?.notes}>
                  {saved?.notes || "—"}
                </td>
                <td className="px-2 py-2">
                  <SaveMenu productId={p.id} saved={saved} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function SavedProducts() {
  const { rows } = useRows();
  const watchlists = useLiveQuery(() => db.watchlists.orderBy("createdAt").toArray(), [], []);
  const [view, setView] = useState<View>("promising");
  const [watchlist, setWatchlist] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [deleting, setDeleting] = useState<string | null>(null);

  const saved = useMemo(() => rows.filter((r) => r.saved), [rows]);
  const stats = useMemo(() => {
    const done = saved.filter((r) => r.saved && realizedProfit(r.saved) != null);
    const profits = done.map((r) => realizedProfit(r.saved!)!);
    const invested = saved.reduce((a, r) => a + (r.saved?.actualPurchasePrice ?? 0) + (r.saved?.actualExtraCosts ?? 0), 0);
    const doneCost = done.reduce((a, r) => a + r.saved!.actualPurchasePrice! + (r.saved!.actualExtraCosts ?? 0), 0);
    const total = profits.reduce((a, b) => a + b, 0);
    return {
      total,
      invested,
      count: done.length,
      roi: doneCost > 0 ? total / doneCost : null,
      openInventory: saved.filter((r) => r.saved?.status === "purchased").length,
    };
  }, [saved]);

  const filtered = useMemo(() => {
    let list = saved;
    if (watchlist) list = list.filter((r) => r.saved?.watchlistIds.includes(watchlist));
    if (view === "promising") list = list.filter((r) => (r.saved?.status === "new" || r.saved?.status === "watching") && !r.analysis.excluded);
    else if (view !== "all") list = list.filter((r) => r.saved?.status === view);
    return sortRows(list, "opportunity");
  }, [saved, view, watchlist]);

  const countFor = (s: SavedStatus) => saved.filter((r) => r.saved?.status === s).length;

  return (
    <>
      <PageHeader title="Saved Products" description="Your watchlists, purchases and completed flips. Realized results are verified figures you entered: separate from model estimates." />

      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Saved" value={saved.length} sub={`${countFor("watching") + countFor("new")} watching`} icon={Bookmark} />
        <StatCard label="In inventory" value={stats.openInventory} sub="purchased, not yet sold" icon={Wallet} />
        <StatCard label="Realized profit" value={formatMoney(stats.total)} sub={`${stats.count} completed flip(s) · verified`} icon={Trophy} tone={stats.total > 0 ? "positive" : stats.total < 0 ? "negative" : undefined} />
        <StatCard label="Realized ROI" value={formatPct(stats.roi)} sub={`${formatMoney(stats.invested)} invested in total`} icon={Wallet} />
      </div>

      <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Watchlists</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-0.5">
            <button onClick={() => setWatchlist(null)} className={cn("flex items-center justify-between rounded-md px-2 py-1.5 text-sm cursor-pointer", watchlist == null ? "bg-accent" : "hover:bg-accent/50")}>
              All saved <span className="text-xs text-muted-foreground tabular">{saved.length}</span>
            </button>
            {watchlists.map((w) => (
              <div key={w.id} className={cn("group flex items-center gap-2 rounded-md px-2 py-1.5 text-sm", watchlist === w.id ? "bg-accent" : "hover:bg-accent/50")}>
                <button onClick={() => setWatchlist(w.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left cursor-pointer">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: w.colour }} />
                  <span className="truncate">{w.name}</span>
                </button>
                <span className="text-xs text-muted-foreground tabular">{saved.filter((r) => r.saved?.watchlistIds.includes(w.id)).length}</span>
                <button onClick={() => setDeleting(w.id)} className="hidden text-muted-foreground hover:text-negative group-hover:block cursor-pointer" aria-label={`Delete ${w.name}`}>
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            ))}
            <form
              className="mt-2 flex gap-1"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!newName.trim()) return;
                await createWatchlist(newName, PROFILE_COLOURS[watchlists.length % PROFILE_COLOURS.length]);
                setNewName("");
              }}
            >
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New watchlist" className="h-8 text-xs" />
              <Button size="icon-sm" type="submit" variant="secondary" aria-label="Create watchlist">
                <Plus />
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="min-w-0">
          <Tabs value={view} onValueChange={(v) => setView(v as View)}>
            <TabsList>
              <TabsTrigger value="promising">Most promising</TabsTrigger>
              <TabsTrigger value="all">All ({saved.length})</TabsTrigger>
              {(Object.keys(SAVED_STATUS_LABELS) as SavedStatus[]).map((s) => (
                <TabsTrigger key={s} value={s}>
                  {SAVED_STATUS_LABELS[s]} ({countFor(s)})
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <div className="mt-4">
            {saved.length === 0 ? (
              <EmptyState icon={Bookmark} title="Nothing saved yet">
                Use the bookmark button on any product to save it, set its status, or add it to a watchlist.
              </EmptyState>
            ) : filtered.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">No saved products in this view.</p>
            ) : view === "promising" ? (
              <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
                {filtered.map((r, i) => (
                  <ProductCard key={r.product.id} row={r} rank={i + 1} />
                ))}
              </div>
            ) : (
              <SavedTable rows={filtered} />
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleting != null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete watchlist?"
        description="Products stay saved; they are only removed from this list."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (deleting) await deleteWatchlist(deleting);
          if (watchlist === deleting) setWatchlist(null);
        }}
      />
    </>
  );
}
