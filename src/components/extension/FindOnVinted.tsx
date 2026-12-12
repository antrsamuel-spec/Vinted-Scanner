import { useLiveQuery } from "dexie-react-hooks";
import { Link } from "react-router-dom";
import { useState } from "react";
import { CircleCheck, CircleDashed, ExternalLink, Play, Puzzle, Square, Trash2, TriangleAlert } from "lucide-react";
import { db } from "@/database/db";
import { useSettings } from "@/hooks/useSettings";
import { useExtension } from "@/hooks/useExtension";
import { extensionBridge } from "@/services/extension/bridge";
import { VINTED_DOMAINS, buildPriceCheckUrl, buildSearchUrl, plannedSearches } from "@/services/extension/vinted";
import type { Product } from "@/types";
import { formatAgo } from "@/utils/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SimpleSelect } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Progress, Spinner } from "@/components/ui/misc";
import { ConfirmDialog, useToast } from "@/components/ui/feedback";
import { Checkbox } from "@/components/ui/checkbox";
import { capturedProductIds, deleteProducts } from "@/services/backup/backup";
import { scanner } from "@/services/scanner/scanner";
import { cn } from "@/lib/utils";

export const EXTENSION_REPO_URL = "https://github.com/antrsamuel-spec/Vinted-Scanner";

export function VintedDomainSelect({ className }: { className?: string }) {
  const { settings, update } = useSettings();
  return (
    <SimpleSelect
      value={settings.general.vintedDomain || undefined}
      placeholder="Choose your Vinted site"
      onValueChange={(v) => void update((s) => ({ ...s, general: { ...s.general, vintedDomain: v } }))}
      options={VINTED_DOMAINS.map((d) => ({ value: d.host, label: d.label }))}
      className={cn("w-64", className)}
    />
  );
}

export function ExtensionStatusBadge() {
  const ext = useExtension();
  return ext.installed ? (
    <Badge variant="positive">
      <CircleCheck /> Extension connected{ext.version ? ` · v${ext.version}` : ""}
    </Badge>
  ) : (
    <Badge variant="outline">
      <CircleDashed /> Extension not detected
    </Badge>
  );
}

/** "Find on Vinted": runs the active profiles as Vinted searches through the extension. */
export function FindOnVintedCard() {
  const { settings } = useSettings();
  const ext = useExtension();
  const toast = useToast();
  const profiles = useLiveQuery(() => db.profiles.orderBy("createdAt").toArray(), [], []);
  const domain = settings.general.vintedDomain;
  const { searches, skipped } = domain ? plannedSearches(domain, profiles) : { searches: [], skipped: [] };
  const run = ext.run;
  const running = !!run?.active;

  const start = async () => {
    const res = await extensionBridge.runSearches(searches.map((s) => ({ url: s.url, label: s.label })));
    if (res.error) toast({ tone: "error", title: "Could not start", body: res.error });
  };

  let blocker: React.ReactNode = null;
  if (!ext.installed)
    blocker = (
      <>
        Install the Vinted Scout browser extension first.{" "}
        <Link to="/data#extension" className="text-primary hover:underline">
          Setup steps
        </Link>
      </>
    );
  else if (!domain) blocker = "Choose your Vinted site above.";
  else if (searches.length === 0)
    blocker = (
      <>
        No active profile has search keywords (or a single brand).{" "}
        <Link to="/profiles" className="text-primary hover:underline">
          Add keywords to a profile
        </Link>
        .
      </>
    );

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Puzzle className="size-4 text-primary" /> Find on Vinted
          </CardTitle>
          <CardDescription>
            Opens each active profile's search on Vinted in a background tab, captures every listing on that results page, then closes the tab. Your filters, rules and
            scores are applied here. Runs only when you click.
          </CardDescription>
        </div>
        <ExtensionStatusBadge />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <VintedDomainSelect />
          {running ? (
            <Button variant="secondary" onClick={() => void extensionBridge.cancelRun()}>
              <Square /> Stop
            </Button>
          ) : (
            <Button disabled={!!blocker} onClick={() => void start()}>
              <Play /> Run my searches{searches.length > 0 ? ` (${searches.length})` : ""}
            </Button>
          )}
          <ClearCapturedButton />
        </div>

        {running && run && (
          <div className="flex flex-col gap-1.5 rounded-md border border-border bg-subtle p-2.5 text-xs">
            <div className="flex items-center gap-2">
              <Spinner className="size-3.5" />
              <span>
                Search {Math.min(run.done + 1, run.total)} of {run.total}
                {run.current ? `: ${run.current}` : ""} · {run.captured} listings captured
              </span>
            </div>
            <Progress value={(run.done / Math.max(1, run.total)) * 100} />
          </div>
        )}
        {!running && run?.finishedAt && (
          <p className="text-xs text-muted-foreground">
            Last run {formatAgo(run.finishedAt)}: {run.done} of {run.total} searches{run.cancelled ? " (stopped)" : ""}, {run.captured} listings captured.
          </p>
        )}

        {blocker && (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
            <span>{blocker}</span>
          </p>
        )}

        {domain && searches.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs">
            {searches.map((s) => (
              <li key={s.profileId} className="flex items-center gap-2">
                <span className="truncate">{s.label}</span>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="ml-auto inline-flex shrink-0 items-center gap-1 text-primary hover:underline">
                  Open search <ExternalLink className="size-3" />
                </a>
              </li>
            ))}
          </ul>
        )}
        {skipped.length > 0 && <p className="text-[11px] text-muted-foreground">Skipped (no keywords, or over the 10-search limit): {skipped.join(", ")}.</p>}
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          Vinted links carry only the search text and price range; brand, size, condition and all advanced filters (e.g. "20+ favourites in under 24 h") are applied
          here after capture. Listings you browse on Vinted yourself are captured too.
        </p>
      </CardContent>
    </Card>
  );
}

/** Setup and status card for the extension (Data Sources page). */
export function ExtensionSetupCard() {
  const ext = useExtension();
  return (
    <Card id="extension">
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Puzzle className="size-4 text-primary" /> Browser extension (capture from Vinted)
          </CardTitle>
          <CardDescription>
            Captures the listings on Vinted pages you open, or that "Run my searches" opens for you, and sends them here. It only reads what the page has already loaded:
            no auto-scrolling, no hidden browsing, no timers.
          </CardDescription>
        </div>
        <ExtensionStatusBadge />
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-xs">
        {ext.installed && (
          <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-subtle p-2.5 text-center">
            {[
              ["Captured (all time)", ext.capturedTotal],
              ["Added this session", ext.ingestedThisSession],
              ["Last capture", ext.lastCaptureAt ? formatAgo(ext.lastCaptureAt) : "never"],
            ].map(([label, v]) => (
              <div key={label as string}>
                <p className="text-sm font-semibold tabular">{v}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
              </div>
            ))}
          </div>
        )}
        <div>
          <p className="mb-1 font-medium">Your Vinted site</p>
          <VintedDomainSelect />
        </div>
        <ol className="flex list-decimal flex-col gap-1 pl-4 leading-relaxed text-muted-foreground">
          <li>
            Download the project from{" "}
            <a href={EXTENSION_REPO_URL} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
              GitHub
            </a>{" "}
            (Code → Download ZIP) and unzip it.
          </li>
          <li>
            In Chrome or Edge open <code className="rounded bg-muted px-1">chrome://extensions</code> (or <code className="rounded bg-muted px-1">edge://extensions</code>) and
            switch on <span className="text-foreground">Developer mode</span>.
          </li>
          <li>
            Click <span className="text-foreground">Load unpacked</span> and select the <code className="rounded bg-muted px-1">extension</code> folder.
          </li>
          <li>Reload this page. The badge above turns green when the extension is connected.</li>
        </ol>
        <p className="leading-relaxed text-muted-foreground">
          The extension connects to Vinted Scout on <code className="rounded bg-muted px-1">localhost</code> and <code className="rounded bg-muted px-1">*.vercel.app</code>. On a
          custom domain, add it to <code className="rounded bg-muted px-1">matches</code> of the last content script in{" "}
          <code className="rounded bg-muted px-1">extension/manifest.json</code>. Note: Vinted's terms may restrict automated collection of its data; the extension acts only on
          pages opened in your own browser, at your request.
        </p>
      </CardContent>
    </Card>
  );
}

/** Plain link to a profile's search on Vinted (no extension needed). */
export function ProfileSearchLink({ filters }: { filters: Parameters<typeof buildSearchUrl>[1] }) {
  const { settings } = useSettings();
  const url = settings.general.vintedDomain ? buildSearchUrl(settings.general.vintedDomain, filters) : null;
  if (!url) return null;
  return (
    <Button asChild size="sm" variant="ghost">
      <a href={url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
        <ExternalLink /> Search on Vinted
      </a>
    </Button>
  );
}

/**
 * Price check: searches Vinted for each product's title (through the extension) so
 * listings of the same or similar items are captured and used for its resale price.
 */
export function usePriceCheck() {
  const { settings } = useSettings();
  const ext = useExtension();
  const toast = useToast();
  const domain = settings.general.vintedDomain;
  const blocked = !ext.installed ? "Install the browser extension (Data Sources) to run price checks." : !domain ? "Choose your Vinted site in Data Sources first." : ext.run?.active ? "A search run is already in progress." : null;

  const run = async (products: Pick<Product, "title" | "brand">[]) => {
    if (blocked) {
      toast({ tone: "error", title: "Price check unavailable", body: blocked });
      return;
    }
    const searches = products
      .map((p) => ({ url: buildPriceCheckUrl(domain, p), label: `Price check: ${p.title}` }))
      .filter((s): s is { url: string; label: string } => !!s.url)
      .slice(0, 10);
    if (searches.length === 0) return;
    const res = await extensionBridge.runSearches(searches);
    if (res.error) toast({ tone: "error", title: "Could not start the price check", body: res.error });
    else
      toast({
        tone: "info",
        title: `Price check started for ${searches.length} item${searches.length === 1 ? "" : "s"}`,
        body: `Similar listings are captured and the resale prices update automatically.${products.length > 10 ? " Only the first 10 are checked per run." : ""}`,
      });
  };
  return { run, blocked, running: !!ext.run?.active };
}

/** Deletes listings captured by the extension, so the next scan starts clean. */
export function ClearCapturedButton() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [keepSaved, setKeepSaved] = useState(true);
  const total = useLiveQuery(() => db.products.where("source").equals("extension").count(), [], 0);
  const savedCaptured = useLiveQuery(
    async () => {
      const ids = (await db.products.where("source").equals("extension").primaryKeys()) as string[];
      return (await db.saved.bulkGet(ids)).filter(Boolean).length;
    },
    [total],
    0,
  );
  const toDelete = keepSaved ? total - savedCaptured : total;
  return (
    <>
      <Button variant="ghost" disabled={total === 0} onClick={() => setOpen(true)}>
        <Trash2 /> Clear captured{total > 0 ? ` (${total})` : ""}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Clear captured listings?"
        description={
          <span className="flex flex-col gap-3">
            <span>
              Deletes the {toDelete} listing{toDelete === 1 ? "" : "s"} captured from Vinted, including their price and favourite history and scores, so your next scan
              starts clean. Imported files, demo data, profiles, rules and settings are not touched. This cannot be undone.
            </span>
            {savedCaptured > 0 && (
              <label className="flex items-center gap-2 text-foreground">
                <Checkbox checked={keepSaved} onCheckedChange={(v) => setKeepSaved(v === true)} />
                Keep the {savedCaptured} saved listing{savedCaptured === 1 ? "" : "s"} (and their notes)
              </label>
            )}
            <span className="text-[11px]">
              Note: favourite growth ("gained X favourites") is measured between scans of the same listing, so it starts over for listings you capture again.
            </span>
          </span>
        }
        confirmLabel={`Delete ${toDelete}`}
        destructive
        onConfirm={async () => {
          const n = await deleteProducts(await capturedProductIds(keepSaved));
          scanner.requestAnalysis("settings", 100);
          toast({ tone: "success", title: `Deleted ${n} captured listing${n === 1 ? "" : "s"}` });
        }}
      />
    </>
  );
}
