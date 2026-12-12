import type { OpportunityWeights } from "@/types";
import { Slider } from "@/components/ui/slider";
import { DEFAULT_SETTINGS } from "@/config/defaults";
import { Button } from "@/components/ui/button";
import { RotateCcw } from "lucide-react";

export const WEIGHT_LABELS: Record<keyof OpportunityWeights, { label: string; hint: string }> = {
  profitability: { label: "Profitability", hint: "Net profit, margin and ROI against your targets" },
  sellingLikelihood: { label: "Selling likelihood", hint: "How likely it is to resell within your horizon" },
  demand: { label: "Demand", hint: "Favourites, engagement velocity, brand & category popularity" },
  competition: { label: "Low competition", hint: "Fewer comparable listings and sellers = higher" },
  freshness: { label: "Freshness", hint: "Newer listings score higher (half-life decay)" },
};

/** Sliders for opportunity weights; shows each as a share of the total. */
export function WeightsEditor({ weights, onChange }: { weights: OpportunityWeights; onChange: (w: OpportunityWeights) => void }) {
  const total = Object.values(weights).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="flex flex-col gap-3">
      {(Object.keys(WEIGHT_LABELS) as Array<keyof OpportunityWeights>).map((k) => (
        <div key={k} className="grid grid-cols-[150px_1fr_56px] items-center gap-3">
          <div>
            <p className="text-sm">{WEIGHT_LABELS[k].label}</p>
            <p className="text-[10px] leading-tight text-muted-foreground">{WEIGHT_LABELS[k].hint}</p>
          </div>
          <Slider value={[weights[k]]} min={0} max={100} step={1} onValueChange={([v]) => onChange({ ...weights, [k]: v })} aria-label={WEIGHT_LABELS[k].label} />
          <span className="text-right text-sm font-medium tabular">{Math.round((weights[k] / total) * 100)}%</span>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <p className="text-[11px] text-muted-foreground">Weights are normalized: only their proportions matter. Missing evidence redistributes weight and lowers confidence.</p>
        <Button size="xs" variant="ghost" onClick={() => onChange({ ...DEFAULT_SETTINGS.ranking.weights })}>
          <RotateCcw /> Defaults
        </Button>
      </div>
    </div>
  );
}
