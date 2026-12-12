import { useEffect, useRef, useState } from "react";
import { Database, Download, HardDrive, RotateCcw, ShieldCheck, Trash2, Upload } from "lucide-react";
import type { AppSettings, NotificationType, ScanInterval, SortMode } from "@/types";
import { useSettings } from "@/hooks/useSettings";
import { resetSettings, db } from "@/database/db";
import { CURRENT_DB_VERSION, BACKUP_FORMAT_VERSION } from "@/database/migrations";
import { clearAllData, downloadText, exportDatabase, getStorageInfo, requestPersistentStorage, restoreBackup, validateBackup, type StorageInfo, type ValidatedBackup } from "@/services/backup/backup";
import { toCsv } from "@/services/data-providers/csv";
import { SORT_LABELS } from "@/services/ranking/sort";
import { scanner } from "@/services/scanner/scanner";
import { formatBytes, formatDate, formatNumber } from "@/utils/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SimpleSelect } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog, useToast } from "@/components/ui/feedback";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/dashboard/StatCard";
import { WeightsEditor } from "@/components/rules/WeightsEditor";
import { NOTIFICATION_TYPE_LABELS } from "@/components/layout/Notifications";

const CURRENCIES = ["EUR", "GBP", "PLN", "CZK", "SEK", "DKK", "HUF", "RON", "USD"];
const LOCALES = [
  ["en-GB", "English (UK)"],
  ["en-US", "English (US)"],
  ["de-DE", "Deutsch"],
  ["fr-FR", "Français"],
  ["es-ES", "Español"],
  ["it-IT", "Italiano"],
  ["nl-NL", "Nederlands"],
  ["pl-PL", "Polski"],
  ["lt-LT", "Lietuvių"],
] as const;
const COUNTRIES = ["", "AT", "BE", "CZ", "DE", "DK", "ES", "FI", "FR", "GB", "GR", "HR", "HU", "IE", "IT", "LT", "LU", "LV", "NL", "PL", "PT", "RO", "SE", "SK", "US"];

/** Percent field backed by a fraction. */
function PctInput({ value, onChange, hint, label }: { value: number; onChange: (v: number) => void; hint?: string; label: string }) {
  return (
    <Field label={label} hint={hint}>
      <NumberInput value={Math.round(value * 1000) / 10} onValueChange={(v) => onChange((v ?? 0) / 100)} suffix="%" />
    </Field>
  );
}

function SectionCard({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

export default function Settings() {
  const { settings: s, update } = useSettings();
  const toast = useToast();
  const set = <K extends keyof AppSettings>(key: K, patch: Partial<AppSettings[K]>) => void update((x) => ({ ...x, [key]: { ...(x[key] as object), ...patch } }));
  const cur = s.general.currency;

  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [pendingBackup, setPendingBackup] = useState<ValidatedBackup | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const backupRef = useRef<HTMLInputElement>(null);
  const refreshInfo = () => void getStorageInfo().then(setInfo);
  useEffect(refreshInfo, []);

  const exportJson = async () => {
    const file = await exportDatabase();
    downloadText(`vinted-scout-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(file));
    localStorage.setItem("vs.lastBackup", String(Date.now()));
    toast({ tone: "success", title: "Backup downloaded", body: `${formatNumber(file.counts.products)} products, ${formatNumber(file.counts.snapshots)} observations.` });
  };
  const exportCsv = async () => {
    const [products, analyses] = await Promise.all([db.products.toArray(), db.analyses.toArray()]);
    const am = new Map(analyses.map((a) => [a.productId, a]));
    const rows = products.map((p) => {
      const a = am.get(p.id);
      return {
        id: p.id,
        title: p.title,
        brand: p.brand ?? "",
        category: p.category ?? "",
        size: p.size ?? "",
        condition: p.condition,
        price: p.price,
        currency: p.currency,
        favourites: p.favourites ?? "",
        status: p.status,
        source: p.source,
        first_seen: new Date(p.firstSeenAt).toISOString(),
        last_seen: new Date(p.lastSeenAt).toISOString(),
        est_resale: a?.resale.value ?? "",
        est_net_profit: a?.profit.netProfit ?? "",
        margin: a?.profit.margin ?? "",
        opportunity: a?.opportunity.value ?? "",
        selling_likelihood: a?.scores.sellingLikelihood.value ?? "",
        demand: a?.scores.demand.value ?? "",
        confidence: a?.opportunity.confidence ?? "",
        url: p.url ?? "",
      };
    });
    downloadText(`vinted-scout-products-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(rows), "text/csv");
  };
  const lastBackup = Number(localStorage.getItem("vs.lastBackup") ?? 0) || null;

  return (
    <>
      <PageHeader title="Settings" description="Stored locally in this browser. Changes to profitability, ranking and notifications re-analyse all products automatically." />
      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="profit">Profitability</TabsTrigger>
          <TabsTrigger value="ranking">Ranking</TabsTrigger>
          <TabsTrigger value="scanner">Scanner & alerts</TabsTrigger>
          <TabsTrigger value="data">Data management</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Region & display">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Currency" hint="Default for imported prices without a currency.">
                <SimpleSelect value={s.general.currency} onValueChange={(v) => set("general", { currency: v })} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
              </Field>
              <Field label="Country">
                <SimpleSelect value={s.general.country || "none"} onValueChange={(v) => set("general", { country: v === "none" ? "" : v })} options={COUNTRIES.map((c) => ({ value: c || "none", label: c || "Not set" }))} />
              </Field>
              <Field label="Language & number format" hint="Controls number, currency and date formatting. The interface text is in English.">
                <SimpleSelect value={s.general.locale} onValueChange={(v) => set("general", { locale: v })} options={LOCALES.map(([v, l]) => ({ value: v, label: l }))} />
              </Field>
              <Field label="Theme">
                <SimpleSelect<AppSettings["general"]["theme"]>
                  value={s.general.theme}
                  onValueChange={(theme) => set("general", { theme })}
                  options={[
                    { value: "dark", label: "Dark" },
                    { value: "light", label: "Light" },
                    { value: "system", label: "System" },
                  ]}
                />
              </Field>
              <Field label="Default start page">
                <SimpleSelect<AppSettings["general"]["landingPage"]>
                  value={s.general.landingPage}
                  onValueChange={(landingPage) => set("general", { landingPage })}
                  options={[
                    { value: "/", label: "Overview" },
                    { value: "/scanner", label: "Live Scanner" },
                    { value: "/saved", label: "Saved Products" },
                    { value: "/analytics", label: "Market Analytics" },
                  ]}
                />
              </Field>
              <Field label="Default dashboard sort">
                <SimpleSelect<SortMode> value={s.ranking.defaultSort} onValueChange={(defaultSort) => set("ranking", { defaultSort })} options={(Object.keys(SORT_LABELS) as SortMode[]).map((k) => ({ value: k, label: SORT_LABELS[k] }))} />
              </Field>
            </div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="profit" className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Buying costs" description="Applied to every listing's purchase price.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Buyer fee (fixed)" hint="e.g. a buyer-protection fee per order.">
                <NumberInput value={s.profit.buyerFeeFixed} onValueChange={(v) => set("profit", { buyerFeeFixed: v ?? 0 })} suffix={cur} />
              </Field>
              <PctInput label="Buyer fee (% of price)" value={s.profit.buyerFeePct} onChange={(v) => set("profit", { buyerFeePct: v })} />
              <Field label="Default inbound shipping" hint="Used when a listing doesn't state shipping.">
                <NumberInput value={s.profit.inboundShipping} onValueChange={(v) => set("profit", { inboundShipping: v ?? 0 })} suffix={cur} />
              </Field>
            </div>
          </SectionCard>
          <SectionCard title="Reselling costs" description="Applied when you resell the item.">
            <div className="grid gap-3 sm:grid-cols-2">
              <PctInput label="Selling fee (% of resale)" value={s.profit.sellingFeePct} onChange={(v) => set("profit", { sellingFeePct: v })} hint="0% on platforms where the buyer pays fees." />
              <Field label="Selling fee (fixed)">
                <NumberInput value={s.profit.sellingFeeFixed} onValueChange={(v) => set("profit", { sellingFeeFixed: v ?? 0 })} suffix={cur} />
              </Field>
              <Field label="Shipping you pay as seller">
                <NumberInput value={s.profit.outboundShipping} onValueChange={(v) => set("profit", { outboundShipping: v ?? 0 })} suffix={cur} />
              </Field>
              <Field label="Packaging">
                <NumberInput value={s.profit.packaging} onValueChange={(v) => set("profit", { packaging: v ?? 0 })} suffix={cur} />
              </Field>
              <Field label="Cleaning / repair (default)">
                <NumberInput value={s.profit.repair} onValueChange={(v) => set("profit", { repair: v ?? 0 })} suffix={cur} />
              </Field>
              <Field label="Other expenses">
                <NumberInput value={s.profit.other} onValueChange={(v) => set("profit", { other: v ?? 0 })} suffix={cur} />
              </Field>
            </div>
          </SectionCard>
          <SectionCard title="Targets" description="Used to score profitability and to cap opportunities below your minimum.">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Minimum net profit">
                <NumberInput value={s.profit.minProfit} onValueChange={(v) => set("profit", { minProfit: v ?? 0 })} suffix={cur} />
              </Field>
              <PctInput label="Target margin" value={s.profit.minMargin} onChange={(v) => set("profit", { minMargin: v })} />
              <PctInput label="Target ROI" value={s.profit.minRoi} onChange={(v) => set("profit", { minRoi: v })} />
            </div>
          </SectionCard>
          <SectionCard title="Resale estimation model" description="How resale prices are estimated from other listings.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="Method"
                className="sm:col-span-2"
                hint="Similar titles: median price of listings with the same or a similar title, plus your markup. Falls back to category comparables when there are too few matches."
              >
                <SimpleSelect
                  value={s.profit.resaleMethod}
                  onValueChange={(v) => set("profit", { resaleMethod: v as "similar-titles" | "comparables" })}
                  options={[
                    { value: "similar-titles", label: "Similar titles: median + markup" },
                    { value: "comparables", label: "Category comparables (brand, category, condition)" },
                  ]}
                />
              </Field>
              <PctInput
                label="Markup on similar-title median"
                value={s.profit.similarMarkup}
                onChange={(v) => set("profit", { similarMarkup: Math.min(1, Math.max(-0.5, v)) })}
                hint="Resale = median of similar listings × (1 + markup). Default 10%."
              />
              <PctInput
                label="Minimum title match"
                value={s.profit.titleSimilarity}
                onChange={(v) => set("profit", { titleSimilarity: Math.min(1, Math.max(0.3, v)) })}
                hint="Share of matching title words for a listing to count as similar. 100% = same words only; lower = looser matches."
              />
              <PctInput
                label="Asking-to-sale ratio"
                value={s.profit.askingToSaleRatio}
                onChange={(v) => set("profit", { askingToSaleRatio: Math.min(1.5, Math.max(0.3, v)) })}
                hint="When only active asking prices are known, resale = median asking × this ratio. An explicit assumption: adjust it to your experience."
              />
              <Field label="Minimum comparables" hint="Below this, no resale estimate is produced (no guessing).">
                <NumberInput value={s.profit.minComparables} onValueChange={(v) => set("profit", { minComparables: Math.max(2, Math.round(v ?? 3)) })} />
              </Field>
            </div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="ranking" className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Opportunity score weights" description="How much each dimension contributes to the overall score.">
            <WeightsEditor weights={s.ranking.weights} onChange={(weights) => set("ranking", { weights })} />
          </SectionCard>
          <div className="flex flex-col gap-4">
            <SectionCard title="Missing-data handling">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Uncertainty prior" hint="Score assumed for missing evidence. The overall score is pulled toward it in proportion to missing data, so thin listings can't rank high.">
                  <NumberInput value={s.ranking.uncertaintyPrior} onValueChange={(v) => set("ranking", { uncertaintyPrior: Math.min(100, Math.max(0, v ?? 25)) })} suffix="/100" />
                </Field>
                <PctInput
                  label="Evidence counted as complete at"
                  value={s.ranking.fullEvidenceAt}
                  onChange={(v) => set("ranking", { fullEvidenceAt: Math.min(1, Math.max(0.4, v)) })}
                  hint="Listings whose evidence is at least this complete are not pulled toward the prior, so strong listings can reach 80–100. 100% = the strictest (old) behaviour."
                />
                <Field label="Selling horizon" hint="Time window for selling likelihood and sell-through.">
                  <NumberInput value={s.ranking.sellingHorizonDays} onValueChange={(v) => set("ranking", { sellingHorizonDays: Math.max(1, Math.round(v ?? 14)) })} suffix="days" />
                </Field>
                <Field label="Freshness half-life" hint="Freshness score halves every N hours.">
                  <NumberInput value={s.ranking.freshnessHalfLifeHours} onValueChange={(v) => set("ranking", { freshnessHalfLifeHours: Math.max(1, v ?? 48) })} suffix="hours" />
                </Field>
              </div>
            </SectionCard>
            <SectionCard title="Visibility thresholds" description="Applied to all ranked lists.">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Min. selling likelihood">
                  <NumberInput value={s.ranking.minSellingLikelihood} onValueChange={(v) => set("ranking", { minSellingLikelihood: v ?? 0 })} suffix="/100" />
                </Field>
                <Field label="Min. confidence">
                  <NumberInput value={s.ranking.minConfidence} onValueChange={(v) => set("ranking", { minConfidence: v ?? 0 })} suffix="%" />
                </Field>
                <label className="flex items-center justify-between gap-2 text-sm sm:col-span-2">
                  Hide suspected re-posts (duplicates)
                  <Switch checked={s.ranking.hideDuplicates} onCheckedChange={(v) => set("ranking", { hideDuplicates: v })} />
                </label>
                <label className="flex items-center justify-between gap-2 text-sm sm:col-span-2">
                  Hide sold / unavailable listings
                  <Switch checked={s.ranking.hideUnavailable} onCheckedChange={(v) => set("ranking", { hideUnavailable: v })} />
                </label>
              </div>
            </SectionCard>
          </div>
        </TabsContent>

        <TabsContent value="scanner" className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Scanner" description="The scanner runs only while this tab is open.">
            <div className="flex flex-col gap-3">
              <Field label="Scan interval">
                <SimpleSelect<string>
                  value={String(s.scanner.intervalMinutes)}
                  onValueChange={(v) => void scanner.setInterval(Number(v) as ScanInterval)}
                  options={[1, 5, 15, 30, 60].map((m) => ({ value: String(m), label: `${m} minute${m === 1 ? "" : "s"}` }))}
                />
              </Field>
              <label className="flex items-center justify-between text-sm">
                Scanner running
                <Switch checked={s.scanner.enabled} onCheckedChange={(v) => void (v ? scanner.start() : scanner.pause())} />
              </label>
              <p className="text-xs text-muted-foreground">Feeds and active profiles are configured in Data Sources and Search Profiles.</p>
            </div>
          </SectionCard>
          <SectionCard title="Notifications" description="In-app only; nothing is sent anywhere.">
            <div className="flex flex-col gap-2.5">
              {(Object.keys(NOTIFICATION_TYPE_LABELS) as NotificationType[]).map((t) => (
                <label key={t} className="flex items-center justify-between gap-3 text-sm">
                  {NOTIFICATION_TYPE_LABELS[t]}
                  <Switch checked={s.notifications.enabled[t]} onCheckedChange={(v) => set("notifications", { enabled: { ...s.notifications.enabled, [t]: v } })} />
                </label>
              ))}
              <div className="mt-2 grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
                <Field label="Score threshold">
                  <NumberInput value={s.notifications.scoreThreshold} onValueChange={(v) => set("notifications", { scoreThreshold: v ?? 75 })} suffix="/100" />
                </Field>
                <PctInput label="Minimum price drop" value={s.notifications.priceDropPct} onChange={(v) => set("notifications", { priceDropPct: v })} />
                <Field label="Engagement spike" hint="Observed favourites per day.">
                  <NumberInput value={s.notifications.engagementPerDay} onValueChange={(v) => set("notifications", { engagementPerDay: v ?? 10 })} suffix="/day" />
                </Field>
                <Field label="Saved product score change">
                  <NumberInput value={s.notifications.savedScoreDelta} onValueChange={(v) => set("notifications", { savedScoreDelta: v ?? 10 })} suffix="points" />
                </Field>
              </div>
            </div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="data" className="grid gap-4 lg:grid-cols-2">
          <SectionCard title="Local database" description="IndexedDB in this browser on this device. It does not sync across browsers or devices: use backups to move data.">
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-md border border-border p-2">
                  <p className="text-muted-foreground">Storage used (origin)</p>
                  <p className="mt-0.5 text-sm font-medium">{formatBytes(info?.usage)}</p>
                </div>
                <div className="rounded-md border border-border p-2">
                  <p className="text-muted-foreground">Available quota</p>
                  <p className="mt-0.5 text-sm font-medium">{formatBytes(info?.quota)}</p>
                </div>
              </div>
              <table className="w-full text-xs">
                <tbody>
                  {info &&
                    Object.entries(info.counts).map(([t, n]) => (
                      <tr key={t} className="border-t border-border/50">
                        <td className="py-1 text-muted-foreground">{t}</td>
                        <td className="py-1 text-right tabular">{formatNumber(n)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <Database className="size-3.5" /> Schema v{CURRENT_DB_VERSION} · backup format v{BACKUP_FORMAT_VERSION}
                {info?.persisted ? (
                  <Badge variant="positive">
                    <ShieldCheck /> Persistent storage
                  </Badge>
                ) : (
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={async () => {
                      const ok = await requestPersistentStorage();
                      toast({ tone: ok ? "success" : "info", title: ok ? "Persistent storage granted" : "Browser declined persistent storage", body: ok ? undefined : "Data is still saved, but the browser may evict it under storage pressure. Keep backups." });
                      refreshInfo();
                    }}
                  >
                    <HardDrive /> Request persistent storage
                  </Button>
                )}
                <Button size="xs" variant="ghost" onClick={refreshInfo}>
                  Refresh
                </Button>
              </div>
            </div>
          </SectionCard>
          <SectionCard title="Backup & restore" description={lastBackup ? `Last backup downloaded ${formatDate(lastBackup)}.` : "No backup downloaded from this browser yet."}>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void exportJson()}>
                  <Download /> Export full backup (JSON)
                </Button>
                <Button variant="secondary" onClick={() => void exportCsv()}>
                  <Download /> Export products (CSV)
                </Button>
              </div>
              <Button variant="secondary" className="self-start" onClick={() => backupRef.current?.click()}>
                <Upload /> Import backup…
              </Button>
              <input
                ref={backupRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  try {
                    setPendingBackup(validateBackup(await f.text()));
                  } catch (err) {
                    toast({ tone: "error", title: "Invalid backup", body: (err as Error).message });
                  }
                }}
              />
              <p className="text-[11px] text-muted-foreground">Backups contain all products, history, profiles, rules, saved items, settings and notifications.</p>
            </div>
          </SectionCard>
          <SectionCard title="Reset" description="These actions cannot be undone. Export a backup first.">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setConfirmReset(true)}>
                <RotateCcw /> Reset settings to defaults
              </Button>
              <Button variant="destructive" onClick={() => setConfirmClear(true)}>
                <Trash2 /> Delete all local data
              </Button>
            </div>
          </SectionCard>
        </TabsContent>
      </Tabs>

      <Dialog open={pendingBackup != null} onOpenChange={(o) => !o && setPendingBackup(null)}>
        {pendingBackup && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Restore backup</DialogTitle>
              <DialogDescription>Exported {pendingBackup.exportedAt.slice(0, 19).replace("T", " ")} UTC</DialogDescription>
            </DialogHeader>
            <DialogBody className="flex flex-col gap-3 text-xs">
              <table className="w-full">
                <tbody>
                  {Object.entries(pendingBackup.counts).map(([t, n]) => (
                    <tr key={t} className="border-t border-border/50">
                      <td className="py-1 text-muted-foreground">{t}</td>
                      <td className="py-1 text-right tabular">{formatNumber(n)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {pendingBackup.warnings.map((w) => (
                <p key={w} className="text-warning">
                  {w}
                </p>
              ))}
              <p className="text-muted-foreground">
                <span className="font-medium text-foreground">Merge</span> adds and updates records, keeping your current data. <span className="font-medium text-foreground">Replace</span> deletes all current data first.
              </p>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setPendingBackup(null)}>
                Cancel
              </Button>
              {(["merge", "replace"] as const).map((mode) => (
                <Button
                  key={mode}
                  variant={mode === "replace" ? "destructive" : "default"}
                  onClick={async () => {
                    try {
                      await restoreBackup(pendingBackup, mode);
                      setPendingBackup(null);
                      await scanner.analyseNow("import");
                      refreshInfo();
                      toast({ tone: "success", title: mode === "merge" ? "Backup merged" : "Backup restored" });
                    } catch (err) {
                      toast({ tone: "error", title: "Restore failed", body: (err as Error).message });
                    }
                  }}
                >
                  {mode === "merge" ? "Merge" : "Replace everything"}
                </Button>
              ))}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset settings?"
        description="All settings return to defaults. Products, profiles, rules and saved items are kept."
        confirmLabel="Reset"
        onConfirm={async () => {
          await scanner.pause();
          await resetSettings();
          scanner.requestAnalysis("settings", 50);
        }}
      />
      <ConfirmDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        title="Delete all local data?"
        description="Every product, observation, profile, rule, saved item, notification and setting in this browser will be permanently deleted."
        confirmText="DELETE"
        confirmLabel="Delete everything"
        destructive
        onConfirm={async () => {
          await scanner.pause();
          await clearAllData();
          refreshInfo();
          toast({ tone: "success", title: "All local data deleted" });
        }}
      />
    </>
  );
}
