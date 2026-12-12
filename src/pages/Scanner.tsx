import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Info, Pause, Play, Plus, Radio, RefreshCw, Rss, TriangleAlert } from "lucide-react";
import { db, patchProfile } from "@/database/db";
import { useRows } from "@/hooks/useProducts";
import { useScanner } from "@/hooks/useScanner";
import { scanner } from "@/services/scanner/scanner";
import { formatAgo, formatDate } from "@/utils/format";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SimpleSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/misc";
import { PageHeader } from "@/components/dashboard/StatCard";
import { RankedResults } from "@/components/scanner/RankedResults";
import { countdown } from "@/components/layout/ScannerStatus";
import { FindOnVintedCard } from "@/components/extension/FindOnVinted";

const INTERVALS = [1, 5, 15, 30, 60] as const;

export default function Scanner() {
  const s = useScanner();
  const { rows, loading } = useRows();
  const profiles = useLiveQuery(() => db.profiles.orderBy("createdAt").toArray(), [], []);
  const log = useLiveQuery(() => db.scanLog.orderBy("at").reverse().limit(12).toArray(), [], []);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const matchCount = (id: string) => rows.filter((r) => r.analysis.matchedProfileIds.includes(id) && !r.analysis.excluded).length;

  return (
    <>
      <PageHeader
        title="Live Scanner"
        description="Runs your active search profiles and rules against all stored listings, re-scores everything, and polls authorized feeds on an interval."
      />

      <div className="mb-4">
        <FindOnVintedCard />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <span className={cn("size-2 rounded-full", s.enabled ? "bg-positive animate-pulse-dot" : "bg-muted-foreground/50")} />
                {s.busy ? "Scanning…" : s.enabled ? "Scanner running" : "Scanner paused"}
              </CardTitle>
              <CardDescription>
                {s.enabled ? `Next cycle in ${countdown(s.nextRunAt, now)}` : "Start to re-scan on an interval."} · Last run {formatAgo(s.lastRunAt, now)}
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={s.busy} onClick={() => void scanner.runNow()}>
                <RefreshCw className={cn(s.busy && "animate-spin")} /> Scan now
              </Button>
              <Button size="sm" variant={s.enabled ? "secondary" : "default"} onClick={() => void (s.enabled ? scanner.pause() : scanner.start())}>
                {s.enabled ? <Pause /> : <Play />} {s.enabled ? "Pause" : "Start"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-xs text-muted-foreground">Interval</span>
              <SimpleSelect
                value={String(s.intervalMinutes)}
                onValueChange={(v) => void scanner.setInterval(Number(v))}
                options={INTERVALS.map((m) => ({ value: String(m), label: m === 60 ? "Every 60 minutes" : `Every ${m} minute${m === 1 ? "" : "s"}` }))}
                className="w-48"
              />
              <Badge variant={s.pollingSources > 0 ? "positive" : "outline"}>
                <Rss /> {s.pollingSources > 0 ? `${s.pollingSources} live feed` : "No live feed"}
              </Badge>
            </div>
            {s.lastSummary && (
              <div className="grid grid-cols-4 gap-2 rounded-md border border-border bg-subtle p-2.5 text-center">
                {[
                  ["Analysed", s.lastSummary.productsAnalysed],
                  ["Fetched", s.lastSummary.fetched],
                  ["New rule matches", s.lastSummary.newMatches],
                  ["Alerts", s.lastSummary.notifications],
                ].map(([label, v]) => (
                  <div key={label as string}>
                    <p className="text-base font-semibold tabular">{v}</p>
                    <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
                  </div>
                ))}
              </div>
            )}
            {s.lastError && (
              <p className="flex items-start gap-2 rounded-md border border-warning/30 bg-warning/10 p-2 text-xs text-warning">
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {s.lastError}
              </p>
            )}
            <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Scanning only runs while this browser tab is open: there is no background server. Each cycle polls the authorized feed configured in{" "}
                <Link to="/data" className="text-primary hover:underline">
                  Data Sources
                </Link>{" "}
                (if any), stores new observations, then re-analyses every product so time-based metrics, scores and rules stay current. Listings from Vinted arrive through
                the browser extension (pages you open, or "Run my searches"); Vinted Scout never bypasses logins or bot protection.
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div>
              <CardTitle>Active profiles</CardTitle>
              <CardDescription>Toggle which profiles run. Each has its own filters, rules and profit requirements.</CardDescription>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link to="/profiles">
                <Plus /> Manage
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            {profiles.length === 0 && (
              <p className="py-4 text-xs text-muted-foreground">
                No profiles yet. Without profiles every product is still ranked; profiles narrow results to what you are hunting for.{" "}
                <Link to="/profiles" className="text-primary hover:underline">
                  Create one
                </Link>
                .
              </p>
            )}
            {profiles.map((p) => (
              <div key={p.id} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-1.5 hover:bg-accent/40">
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.colour }} />
                <Link to={`/profiles?edit=${p.id}`} className="min-w-0 flex-1 truncate text-sm hover:underline">
                  {p.name}
                </Link>
                <span className="text-xs text-muted-foreground tabular">{p.active ? `${matchCount(p.id)} matches` : "inactive"}</span>
                <Switch
                  checked={p.active}
                  onCheckedChange={async (v) => {
                    await patchProfile(p.id, { active: v });
                    scanner.requestAnalysis("settings", 100);
                  }}
                  aria-label={`Toggle ${p.name}`}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <section className="mt-6">
        <div className="mb-3 flex items-center gap-2">
          <Radio className="size-4 text-primary" />
          <h3 className="text-sm font-semibold">Ranked results</h3>
        </div>
        {loading ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        ) : rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
            No data to scan yet.{" "}
            <Link to="/data" className="text-primary hover:underline">
              Import listings
            </Link>{" "}
            to begin.
          </div>
        ) : (
          <RankedResults rows={rows} storageKey="scanner" defaultView="table" />
        )}
      </section>

      <section className="mt-6">
        <h3 className="mb-3 text-sm font-semibold">Scan log</h3>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[640px] text-xs">
            <thead className="bg-subtle text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr>
                {["Time", "Trigger", "Duration", "Analysed", "Fetched", "New matches", "Alerts", "Status"].map((h) => (
                  <th key={h} className="px-3 py-2 text-left font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {log.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                    No scans yet.
                  </td>
                </tr>
              )}
              {log.map((e) => (
                <tr key={e.id} className="border-t border-border/70">
                  <td className="px-3 py-1.5 tabular">{formatDate(e.at)}</td>
                  <td className="px-3 py-1.5 capitalize">{e.trigger}</td>
                  <td className="px-3 py-1.5 tabular">{e.durationMs} ms</td>
                  <td className="px-3 py-1.5 tabular">{e.productsAnalysed}</td>
                  <td className="px-3 py-1.5 tabular">{e.fetched}</td>
                  <td className="px-3 py-1.5 tabular">{e.newMatches}</td>
                  <td className="px-3 py-1.5 tabular">{e.notifications}</td>
                  <td className="max-w-[280px] truncate px-3 py-1.5" title={e.error}>
                    {e.error ? <span className="text-warning">{e.error}</span> : <span className="text-positive">OK</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
