import type { OpportunityTier, Provenance } from "@/types";
import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";
import { formatMoney, formatPct, PROVENANCE_LABEL } from "@/utils/format";
import { TIER_LABEL } from "@/services/ranking/opportunity";
import { DEAL_FULL_DISCOUNT, DEAL_FULL_PROFIT, DEAL_PARTS, DEAL_TIER_LABEL, dealTier, type DealScore } from "@/services/ranking/deal";

export function scoreTone(v: number | null | undefined): "positive" | "neutral" | "warning" | "negative" | "none" {
  if (v == null) return "none";
  if (v >= 70) return "positive";
  if (v >= 50) return "neutral";
  if (v >= 35) return "warning";
  return "negative";
}

/** Deal score ring with a tooltip that breaks the score into its three parts. */
export function DealRing({ deal, size = 44 }: { deal: DealScore; size?: number }) {
  return (
    <Tooltip
      content={
        deal.value == null ? (
          "No resale estimate yet, so no deal score. Price check finds similar listings."
        ) : (
          <span className="block text-xs">
            <span className="font-medium">Deal score {deal.value}</span>
            <span className="block text-muted-foreground">
              Profit {deal.profit}/{DEAL_PARTS.profit} (full at €{DEAL_FULL_PROFIT} net)
              <br />
              Selling likelihood {deal.selling}/{DEAL_PARTS.selling}
              {deal.sellingKnown ? "" : " (unknown, 40 assumed)"}
              <br />
              Below similar {deal.discount}/{DEAL_PARTS.discount} (full at {Math.round(DEAL_FULL_DISCOUNT * 100)}%)
            </span>
          </span>
        )
      }
    >
      <div>
        <ScoreRing value={deal.value} size={size} />
      </div>
    </Tooltip>
  );
}

export function DealBadge({ value }: { value: number | null }) {
  const tier = dealTier(value);
  const cls = {
    top: "border-positive/30 bg-positive/12 text-positive",
    good: "border-positive/20 bg-positive/8 text-positive",
    fair: "border-info/25 bg-info/10 text-info",
    weak: "border-border bg-muted text-muted-foreground",
    none: "border-border bg-muted text-muted-foreground",
  }[tier];
  return <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide", cls)}>{DEAL_TIER_LABEL[tier]}</span>;
}

const TONE_TEXT = { positive: "text-positive", neutral: "text-foreground", warning: "text-warning", negative: "text-negative", none: "text-muted-foreground" };
const TONE_BG = { positive: "bg-positive", neutral: "bg-info", warning: "bg-warning", negative: "bg-negative", none: "bg-muted-foreground/40" };

/** Circular gauge for the opportunity score. */
export function ScoreRing({ value, confidence, size = 44 }: { value: number | null; confidence?: number; size?: number }) {
  const tone = scoreTone(value);
  const r = size / 2 - 3.5;
  const c = 2 * Math.PI * r;
  const pct = value == null ? 0 : value / 100;
  return (
    <Tooltip content={confidence != null ? `Opportunity ${value == null ? "unavailable" : Math.round(value)} · ${formatPct(confidence)} confidence` : undefined}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={3.5} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - pct)}
            className={cn("transition-[stroke-dashoffset] duration-500", {
              "stroke-positive": tone === "positive",
              "stroke-info": tone === "neutral",
              "stroke-warning": tone === "warning",
              "stroke-negative": tone === "negative",
              "stroke-transparent": tone === "none",
            })}
            style={{ opacity: confidence != null ? 0.45 + 0.55 * confidence : 1 }}
          />
        </svg>
        <span className={cn("absolute inset-0 flex items-center justify-center text-sm font-semibold tabular", TONE_TEXT[tone])} style={{ fontSize: size < 31 ? 9.5 : size < 40 ? 11 : 13 }}>
          {value == null ? "—" : Math.round(value)}
        </span>
      </div>
    </Tooltip>
  );
}

/** Compact horizontal score bar with label. */
export function ScoreBar({ label, value, confidence, hint }: { label: string; value: number | null; confidence?: number; hint?: string }) {
  const tone = scoreTone(value);
  return (
    <Tooltip content={hint}>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-muted-foreground">{label}</span>
          <span className={cn("font-medium tabular", TONE_TEXT[tone])}>{value == null ? "n/a" : Math.round(value)}</span>
        </div>
        <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
          <div className={cn("h-full rounded-full", TONE_BG[tone])} style={{ width: `${value ?? 0}%`, opacity: confidence != null ? 0.45 + 0.55 * confidence : 1 }} />
        </div>
      </div>
    </Tooltip>
  );
}

export function TierBadge({ tier }: { tier: OpportunityTier }) {
  const cls = {
    top: "border-positive/30 bg-positive/12 text-positive",
    strong: "border-positive/20 bg-positive/8 text-positive",
    moderate: "border-info/25 bg-info/10 text-info",
    weak: "border-warning/25 bg-warning/10 text-warning",
    poor: "border-border bg-muted text-muted-foreground",
  }[tier];
  return <span className={cn("rounded-md border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide", cls)}>{TIER_LABEL[tier]}</span>;
}

/** Money with profit colouring. */
export function Money({ value, signed, className, estimated }: { value: number | null | undefined; signed?: boolean; className?: string; estimated?: boolean }) {
  const tone = value == null ? "text-muted-foreground" : signed ? (value > 0 ? "text-positive" : value < 0 ? "text-negative" : "") : "";
  return (
    <span className={cn("tabular", tone, className)}>
      {estimated && value != null && <span className="mr-0.5 text-muted-foreground/70">≈</span>}
      {formatMoney(value, { signed })}
    </span>
  );
}

const PROV_DOT: Record<Provenance, string> = {
  observed: "bg-positive",
  derived: "bg-info",
  estimated: "bg-warning",
  unavailable: "bg-muted-foreground/40",
};

/** Small dot that explains where a value came from. */
export function ProvenanceDot({ provenance, note }: { provenance: Provenance; note?: string }) {
  return (
    <Tooltip
      content={
        <span>
          <span className="font-medium">{PROVENANCE_LABEL[provenance]}</span>
          {note ? <span className="block text-muted-foreground">{note}</span> : null}
        </span>
      }
    >
      <span className={cn("inline-block size-1.5 shrink-0 rounded-full", PROV_DOT[provenance])} />
    </Tooltip>
  );
}

export function ProvenanceLegend() {
  return (
    <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
      {(Object.keys(PROV_DOT) as Provenance[]).map((p) => (
        <span key={p} className="inline-flex items-center gap-1.5">
          <span className={cn("size-1.5 rounded-full", PROV_DOT[p])} />
          {PROVENANCE_LABEL[p]}
        </span>
      ))}
    </div>
  );
}
