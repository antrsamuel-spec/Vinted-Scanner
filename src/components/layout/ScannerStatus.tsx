import { Pause, Play, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useScanner } from "@/hooks/useScanner";
import { scanner } from "@/services/scanner/scanner";
import { Button } from "@/components/ui/button";
import { Tooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatAgo } from "@/utils/format";

function useNow(intervalMs = 15_000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function countdown(target: number | null, now: number): string {
  if (target == null) return "—";
  const s = Math.max(0, Math.round((target - now) / 1000));
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

/** Compact scanner widget for the sidebar. */
export function ScannerStatus({ collapsed }: { collapsed?: boolean }) {
  const s = useScanner();
  const now = useNow(1000);
  const state = s.busy ? "Scanning" : s.enabled ? "Running" : "Paused";
  const dot = s.lastError ? "bg-warning" : s.enabled ? "bg-positive" : "bg-muted-foreground/50";
  return (
    <div className={cn("rounded-lg border border-border bg-card p-2.5", collapsed && "p-1.5")}>
      <div className="flex items-center gap-2">
        <span className={cn("size-2 shrink-0 rounded-full", dot, (s.enabled || s.busy) && "animate-pulse-dot")} />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium">Scanner · {state}</p>
            <p className="truncate text-[11px] text-muted-foreground tabular">
              {s.busy ? "Analysing…" : s.enabled ? `Next in ${countdown(s.nextRunAt, now)}` : `Last ${formatAgo(s.lastRunAt, now)}`}
            </p>
          </div>
        )}
        <Tooltip content={s.enabled ? "Pause scanning" : `Start scanning every ${s.intervalMinutes} min`}>
          <Button size="icon-sm" variant={s.enabled ? "secondary" : "default"} onClick={() => void (s.enabled ? scanner.pause() : scanner.start())} aria-label={s.enabled ? "Pause" : "Start"}>
            {s.enabled ? <Pause /> : <Play />}
          </Button>
        </Tooltip>
        {!collapsed && (
          <Tooltip content="Run a scan now">
            <Button size="icon-sm" variant="ghost" disabled={s.busy} onClick={() => void scanner.runNow()} aria-label="Scan now">
              <RefreshCw className={cn(s.busy && "animate-spin")} />
            </Button>
          </Tooltip>
        )}
      </div>
      {!collapsed && s.lastError && <p className="mt-1.5 line-clamp-2 text-[11px] text-warning">{s.lastError}</p>}
    </div>
  );
}
