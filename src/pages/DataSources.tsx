import { useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CheckCircle2, ClipboardPaste, Download, FileUp, FlaskConical, Info, Plug, Rss, ShieldCheck, Trash2, TriangleAlert, Upload } from "lucide-react";
import { db } from "@/database/db";
import { useSettings } from "@/hooks/useSettings";
import { commitImport, CSV_TEMPLATE, JSON_TEMPLATE, previewImport, type ImportPreview } from "@/services/import/importService";
import { createFeedProvider, isValidFeedUrl } from "@/services/data-providers/feedProvider";
import { FIELD_ALIASES } from "@/services/data-providers/normalize";
import { downloadText, removeDemoData } from "@/services/backup/backup";
import { loadDemoData } from "@/demo/loadDemo";
import { scanner } from "@/services/scanner/scanner";
import { formatDate, formatMoney } from "@/utils/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog, useToast } from "@/components/ui/feedback";
import { Spinner } from "@/components/ui/misc";
import { ExtensionSetupCard } from "@/components/extension/FindOnVinted";
import { PageHeader } from "@/components/dashboard/StatCard";

function PreviewPanel({ preview, onCommit, onCancel, busy }: { preview: ImportPreview; onCommit: () => void; onCancel: () => void; busy: boolean }) {
  const r = preview.result;
  return (
    <div className="mt-4 rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2.5">
        <p className="text-sm font-medium">{preview.fileName ?? "Pasted data"}</p>
        <Badge variant="positive">
          <CheckCircle2 /> {r.listings.length} valid
        </Badge>
        {r.rejected.length > 0 && (
          <Badge variant="warning">
            <TriangleAlert /> {r.rejected.length} rejected
          </Badge>
        )}
        <span className="text-xs text-muted-foreground">of {r.received} records</span>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" disabled={busy || r.listings.length === 0} onClick={onCommit}>
            {busy ? <Spinner className="text-primary-foreground" /> : <Upload />} Import {r.listings.length} listings
          </Button>
        </div>
      </div>
      {r.listings.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs">
            <thead className="bg-subtle text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr>
                {["Id", "Title", "Brand", "Category", "Price", "Favourites", "Listed", "Observed", "Status"].map((h) => (
                  <th key={h} className="px-2 py-1.5 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.listings.slice(0, 6).map((l, i) => (
                <tr key={i} className="border-t border-border/60">
                  <td className="px-2 py-1.5 font-mono text-[11px] text-muted-foreground">{l.externalId ?? "—"}</td>
                  <td className="max-w-[220px] truncate px-2 py-1.5">{l.title}</td>
                  <td className="px-2 py-1.5">{l.brand ?? <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-2 py-1.5">{l.category ?? <span className="text-muted-foreground">—</span>}</td>
                  <td className="px-2 py-1.5 tabular">{formatMoney(l.price, { currency: l.currency })}</td>
                  <td className="px-2 py-1.5 tabular">{l.favourites ?? <span className="text-muted-foreground">n/a</span>}</td>
                  <td className="px-2 py-1.5">{l.listedAt ? formatDate(l.listedAt) : <span className="text-muted-foreground">unknown</span>}</td>
                  <td className="px-2 py-1.5">{formatDate(l.observedAt)}</td>
                  <td className="px-2 py-1.5">
                    {l.status}
                    {!l.statusReported && <span className="text-muted-foreground"> (assumed)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {r.listings.length > 6 && <p className="px-3 py-1.5 text-[11px] text-muted-foreground">…and {r.listings.length - 6} more.</p>}
        </div>
      )}
      {r.rejected.length > 0 && (
        <div className="border-t border-border px-3 py-2">
          <p className="mb-1 text-xs font-medium text-warning">Rejected records (not imported)</p>
          <ul className="max-h-28 overflow-y-auto text-[11px] text-muted-foreground">
            {r.rejected.slice(0, 20).map((x) => (
              <li key={x.index}>
                Record {x.index + 1}: {x.reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default function DataSources() {
  const { settings, update } = useSettings();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pasted, setPasted] = useState("");
  const [observedAt, setObservedAt] = useState("");
  const [feedUrl, setFeedUrl] = useState<string | null>(null);
  const [feedTest, setFeedTest] = useState<string | null>(null);
  const [confirmDemoRemove, setConfirmDemoRemove] = useState(false);
  const imports = useLiveQuery(() => db.imports.orderBy("at").reverse().limit(25).toArray(), [], []);
  const demoCount = useLiveQuery(() => db.products.where("source").equals("demo").count(), [], 0);

  const obsTs = observedAt ? new Date(observedAt).getTime() : undefined;

  const handleText = async (text: string, fileName?: string) => {
    try {
      setPreview(await previewImport(text, fileName, obsTs));
    } catch (e) {
      toast({ tone: "error", title: "Could not read data", body: (e as Error).message });
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (files.length === 1) {
      const f = files[0];
      if (f.size > 50 * 1024 * 1024) {
        toast({ tone: "error", title: "File too large", body: "Split files larger than 50 MB." });
        return;
      }
      await handleText(await f.text(), f.name);
      return;
    }
    // Several files: import each directly (e.g. a series of timestamped exports).
    setBusy(true);
    let total = 0;
    try {
      for (const f of Array.from(files)) {
        const p = await previewImport(await f.text(), f.name, obsTs);
        const res = await commitImport(p);
        total += res.record.accepted;
      }
      toast({ tone: "success", title: `Imported ${files.length} files`, body: `${total} observations stored.` });
    } catch (e) {
      toast({ tone: "error", title: "Import failed", body: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      const { ingest } = await commitImport(preview);
      toast({
        tone: "success",
        title: "Import complete",
        body: `${ingest.created} new · ${ingest.updated} updated · ${ingest.duplicates} possible re-posts${ingest.repeatedObservations ? ` · ${ingest.repeatedObservations} repeated observations skipped` : ""}`,
      });
      setPreview(null);
      setPasted("");
    } catch (e) {
      toast({ tone: "error", title: "Import failed", body: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const currentFeed = feedUrl ?? settings.scanner.feedUrl;

  return (
    <>
      <PageHeader
        title="Data Sources"
        description="Listing data enters Vinted Scout only through the sources below. The analysis engine is independent of how data is acquired: every source produces the same normalized, validated records."
      />

      <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-info/25 bg-info/5 p-3 text-xs leading-relaxed">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-info" />
        <p>
          <span className="font-medium">No scraping servers, no bypassing.</span> Vinted does not offer a public API for searching listings. Vinted Scout gets Vinted data
          only through the browser extension, which reads pages opened in your own browser, or from files and feeds you are permitted to use. It never bypasses logins,
          CAPTCHAs, rate limits or bot protection. Missing fields stay marked as unavailable; nothing is filled in.
        </p>
      </div>

      <div className="mb-4">
        <ExtensionSetupCard />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileUp className="size-4 text-primary" /> Import listings (JSON / CSV)
            </CardTitle>
            <CardDescription>
              Each import is stored as a timestamped observation. Importing the same listings again later updates them (no duplicates) and builds price and favourite
              history.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="file">
              <TabsList>
                <TabsTrigger value="file">
                  <Upload /> File
                </TabsTrigger>
                <TabsTrigger value="paste">
                  <ClipboardPaste /> Paste
                </TabsTrigger>
              </TabsList>
              <TabsContent value="file">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    void handleFiles(e.dataTransfer.files);
                  }}
                  onClick={() => fileRef.current?.click()}
                  className={cn(
                    "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-10 text-center transition-colors",
                    dragging ? "border-primary bg-primary/5" : "border-border hover:border-muted-foreground/50",
                  )}
                >
                  {busy ? <Spinner className="size-6" /> : <Upload className="size-6 text-muted-foreground" />}
                  <p className="mt-2 text-sm font-medium">Drop .json or .csv files, or click to browse</p>
                  <p className="text-xs text-muted-foreground">Several files at once are imported in order (useful for a series of exports).</p>
                  <input ref={fileRef} type="file" accept=".json,.csv,.tsv,application/json,text/csv" multiple className="hidden" onChange={(e) => (void handleFiles(e.target.files), (e.target.value = ""))} />
                </div>
              </TabsContent>
              <TabsContent value="paste" className="flex flex-col gap-2">
                <Textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste a JSON array/object or CSV with a header row…" className="min-h-40 font-mono text-xs" />
                <Button size="sm" className="self-start" disabled={!pasted.trim()} onClick={() => void handleText(pasted)}>
                  Preview
                </Button>
              </TabsContent>
            </Tabs>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Field label="Observation time (optional)" hint="When the data was captured, if the file has no timestamp. Defaults to now.">
                <Input type="datetime-local" value={observedAt} onChange={(e) => setObservedAt(e.target.value)} className="w-56" />
              </Field>
              <div className="flex gap-2 pb-5">
                <Button variant="ghost" size="sm" onClick={() => downloadText("vinted-scout-template.csv", CSV_TEMPLATE, "text/csv")}>
                  <Download /> CSV template
                </Button>
                <Button variant="ghost" size="sm" onClick={() => downloadText("vinted-scout-template.json", JSON_TEMPLATE)}>
                  <Download /> JSON template
                </Button>
              </div>
            </div>
            {preview && <PreviewPanel preview={preview} busy={busy} onCommit={() => void commit()} onCancel={() => setPreview(null)} />}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Rss className="size-4 text-primary" /> Authorized JSON feed
              </CardTitle>
              <CardDescription>Polled on every scanner cycle. Use an endpoint you control or are permitted to use. It must return the import JSON format and allow CORS.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Field label="Feed URL (https)">
                <Input value={currentFeed} onChange={(e) => setFeedUrl(e.target.value)} placeholder="https://your-service.example.com/listings.json" />
              </Field>
              {currentFeed && !isValidFeedUrl(currentFeed) && <p className="text-xs text-warning">Enter a valid https URL (http is allowed only for localhost).</p>}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={!isValidFeedUrl(currentFeed)}
                  onClick={async () => {
                    setFeedTest("Testing…");
                    try {
                      const res = await createFeedProvider(currentFeed).fetchListings!({ queries: [], defaultCurrency: settings.general.currency });
                      setFeedTest(`OK: ${res.listings.length} valid of ${res.received} records${res.rejected.length ? ` (${res.rejected.length} rejected: ${res.rejected[0].reason})` : ""}. Nothing stored.`);
                    } catch (e) {
                      setFeedTest(`Failed: ${(e as Error).message}`);
                    }
                  }}
                >
                  <Plug /> Test connection
                </Button>
                <Button
                  size="sm"
                  disabled={!isValidFeedUrl(currentFeed) || currentFeed === settings.scanner.feedUrl}
                  onClick={async () => {
                    await update((s) => ({ ...s, scanner: { ...s.scanner, feedUrl: currentFeed } }));
                    setFeedUrl(null);
                    toast({ tone: "success", title: "Feed URL saved" });
                  }}
                >
                  Save
                </Button>
                <label className="ml-auto flex items-center gap-2 text-sm">
                  Poll on scan
                  <Switch
                    checked={settings.scanner.feedEnabled}
                    disabled={!isValidFeedUrl(settings.scanner.feedUrl)}
                    onCheckedChange={async (v) => {
                      await update((s) => ({ ...s, scanner: { ...s.scanner, feedEnabled: v } }));
                      if (v) void scanner.runNow();
                    }}
                  />
                </label>
              </div>
              {feedTest && <p className={cn("rounded-md bg-subtle p-2 text-xs", feedTest.startsWith("Failed") ? "text-warning" : "text-muted-foreground")}>{feedTest}</p>}
            </CardContent>
          </Card>

          <Card id="demo">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FlaskConical className="size-4 text-warning" /> Demo mode
              </CardTitle>
              <CardDescription>
                Loads ~240 <span className="font-medium text-foreground">synthetic, fictional</span> listings with several days of generated history so you can explore every
                feature. Demo records have no URLs, are badged DEMO everywhere, and can be removed in one click.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center gap-2">
              {demoCount > 0 ? (
                <>
                  <Badge variant="warning">{demoCount} demo products loaded</Badge>
                  <Button size="sm" variant="secondary" className="ml-auto" onClick={() => setConfirmDemoRemove(true)}>
                    <Trash2 /> Remove demo data
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const n = await loadDemoData();
                      toast({ tone: "success", title: "Demo data loaded", body: `${n} synthetic products. Remove them here anytime.` });
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy ? <Spinner /> : <FlaskConical />} Load demo dataset
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Info className="size-4 text-muted-foreground" /> Provider architecture
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs leading-relaxed text-muted-foreground">
              Sources implement the <code className="rounded bg-muted px-1 font-mono text-foreground">ListingProvider</code> interface (
              <code className="font-mono">src/services/data-providers/types.ts</code>) and output normalized listings. To add an authorized integration (e.g. a partner API or your
              own collector), implement <code className="font-mono">fetchListings()</code> and register it in <code className="font-mono">registry.ts</code>: the scanner, scoring,
              rules, history and analytics work unchanged.
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Import history</CardTitle>
          </CardHeader>
          <CardContent>
            {imports.length === 0 ? (
              <p className="text-xs text-muted-foreground">No imports yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-xs">
                  <thead className="text-[10px] uppercase tracking-wide text-muted-foreground">
                    <tr>
                      {["When", "File", "Valid", "Rejected", "New", "Updated", "Re-posts"].map((h) => (
                        <th key={h} className="py-1 text-left font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {imports.map((i) => (
                      <tr key={i.id} className="border-t border-border/50" title={i.errors.slice(0, 5).join("\n")}>
                        <td className="py-1.5 tabular">{formatDate(i.at)}</td>
                        <td className="max-w-[160px] truncate py-1.5">{i.fileName ?? i.source}</td>
                        <td className="tabular">{i.accepted}</td>
                        <td className={cn("tabular", i.rejected > 0 && "text-warning")}>{i.rejected}</td>
                        <td className="tabular">{i.created}</td>
                        <td className="tabular">{i.updated}</td>
                        <td className="tabular">{i.duplicates}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Accepted fields</CardTitle>
            <CardDescription>Column / key names are case-insensitive. Only title and price are required; everything else improves the analysis.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-h-72 overflow-y-auto">
              <table className="w-full text-xs">
                <tbody>
                  {Object.entries(FIELD_ALIASES).map(([field, aliases]) => (
                    <tr key={field} className="border-t border-border/50 first:border-0">
                      <td className="py-1.5 pr-3 font-medium">{field}</td>
                      <td className="py-1.5 font-mono text-[11px] text-muted-foreground">{aliases.join(", ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Nested <code className="font-mono">user</code> objects (id, login, city) and <code className="font-mono">price</code> objects (amount, currency_code) are read
              automatically. Dates may be ISO strings or Unix timestamps. Images can be a list, or URLs separated by “|”.
            </p>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmDemoRemove}
        onOpenChange={setConfirmDemoRemove}
        title="Remove demo data?"
        description={`Deletes all ${demoCount} synthetic demo products with their history, analyses, saved state and notifications. Your real data is not touched.`}
        confirmLabel="Remove demo data"
        destructive
        onConfirm={async () => {
          const n = await removeDemoData();
          await scanner.analyseNow("settings");
          toast({ tone: "success", title: `Removed ${n} demo products` });
        }}
      />
    </>
  );
}
