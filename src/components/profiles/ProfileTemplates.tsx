import { useMemo, useState } from "react";
import { Search, Sparkles, Target, Trophy } from "lucide-react";
import type { SearchProfile } from "@/types";
import type { Row } from "@/hooks/useProducts";
import { createProfile, PROFILE_COLOURS } from "@/config/defaults";
import { GENERAL_TEMPLATES, PROFILE_TEMPLATES, type ProfileTemplate } from "@/config/profileTemplates";
import { findTemplates, profileFromFound, type FinderResult } from "@/services/profiles/finder";
import { NumberInput } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Spinner } from "@/components/ui/misc";
import { formatPct } from "@/utils/format";
import { profileFromSuggestion, suggestProfiles } from "@/services/profiles/suggest";
import { formatMoney } from "@/utils/format";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { scoreTone } from "@/components/products/score";
import { cn } from "@/lib/utils";

function TemplateGrid({ templates, colour, onUse }: { templates: ProfileTemplate[]; colour: (i: number) => string; onUse: (p: SearchProfile) => void }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
      {templates.map((t, i) => (
        <Card key={t.name} className="flex flex-col p-3.5">
          <p className="text-sm font-medium">{t.name}</p>
          <p className="mt-1 text-xs text-muted-foreground">{t.description}</p>
          <div className="mt-2 flex flex-1 flex-wrap content-start gap-1">
            {t.facts.map((f) => (
              <Badge key={f} variant="outline" className="font-normal">
                {f}
              </Badge>
            ))}
          </div>
          <Button size="sm" variant="secondary" className="mt-3 self-start" onClick={() => onUse(createProfile({ name: t.name, colour: colour(i), ...t.build() }))}>
            Use template
          </Button>
        </Card>
      ))}
    </div>
  );
}

/** Finds general filter templates on your data that reach a score target. */
function ScoreTargetFinder({ rows, minProfit, shippingDefault, colour, onUse }: { rows: Row[]; minProfit: number; shippingDefault: number; colour: (i: number) => string; onUse: (p: SearchProfile) => void }) {
  const [minScore, setMinScore] = useState<number | undefined>(80);
  const [minCount, setMinCount] = useState<number | undefined>(20);
  const [result, setResult] = useState<FinderResult | null>(null);
  const [busy, setBusy] = useState(false);
  const target = { score: minScore ?? 80, count: minCount ?? 20 };

  const run = () => {
    setBusy(true);
    // Let the spinner render before the (synchronous) search.
    setTimeout(() => {
      setResult(findTemplates(rows, { minScore: target.score, minCount: target.count, minProfit, shippingDefault }));
      setBusy(false);
    }, 30);
  };

  return (
    <>
      <div className="mb-2 mt-8 flex items-center gap-2">
        <Target className="size-4 text-primary" />
        <h3 className="text-sm font-semibold">Find templates for a score target</h3>
      </div>
      <p className="mb-3 max-w-3xl text-xs text-muted-foreground">
        Tries general filters (price cap, listing age, favourites, discount vs. similar listings) on your data and keeps the ones where enough listings reach your target
        score, picking those listings out as cleanly as possible. Filters can only select listings, not raise their scores, so the target needs that many high scorers in
        your data.
      </p>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Field label="Score at least" className="w-32">
          <NumberInput value={minScore} onValueChange={setMinScore} suffix="/100" />
        </Field>
        <Field label="For at least" className="w-32">
          <NumberInput value={minCount} onValueChange={setMinCount} suffix="listings" />
        </Field>
        <Button onClick={run} disabled={busy || rows.length === 0}>
          {busy ? <Spinner className="text-primary-foreground" /> : <Search />} Find templates
        </Button>
      </div>
      {result && (
        <>
          <p className={cn("mb-3 text-xs", result.reached ? "text-positive" : "text-warning")}>
            Your data has {result.available} listing{result.available === 1 ? "" : "s"} scoring {target.score}+.{" "}
            {result.reached
              ? `These templates each match at least ${target.count} of them.`
              : `No general filter reaches ${target.count} yet; the closest are shown. Capture more listings (Run my searches) to reach the target.`}
          </p>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
            {result.templates.map((t, i) => (
              <Card key={t.name} className="flex flex-col p-3.5">
                <p className="text-sm font-medium leading-tight">{t.name}</p>
                <dl className="mt-2 grid flex-1 grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  <dt className="text-muted-foreground">Score {target.score}+</dt>
                  <dd className={cn("text-right font-medium tabular", t.hits >= target.count ? "text-positive" : "text-warning")}>{t.hits}</dd>
                  <dt className="text-muted-foreground">Matches</dt>
                  <dd className="text-right tabular">{t.matched}</dd>
                  <dt className="text-muted-foreground">Share at target</dt>
                  <dd className="text-right tabular">{formatPct(t.precision)}</dd>
                </dl>
                <Button size="sm" variant="secondary" className="mt-3 self-start" onClick={() => onUse(profileFromFound(t, minProfit, colour(i)))}>
                  Use as profile
                </Button>
              </Card>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export function ProfileTemplates({
  rows,
  minProfit,
  shippingDefault,
  profileCount,
  onUse,
}: {
  rows: Row[];
  minProfit: number;
  shippingDefault: number;
  profileCount: number;
  onUse: (p: SearchProfile) => void;
}) {
  const suggestions = useMemo(() => suggestProfiles(rows, { minProfit }), [rows, minProfit]);
  const colour = (i: number) => PROFILE_COLOURS[(profileCount + i) % PROFILE_COLOURS.length];

  return (
    <>
      <ScoreTargetFinder rows={rows} minProfit={minProfit} shippingDefault={shippingDefault} colour={colour} onUse={onUse} />

      <div className="mb-2 mt-8 flex items-center gap-2">
        <Trophy className="size-4 text-primary" />
        <h3 className="text-sm font-semibold">Best profiles from your data</h3>
      </div>
      <p className="mb-3 max-w-3xl text-xs text-muted-foreground">
        Filter combinations (brand, title phrase, price cap) whose listings scored highest in what you have captured so far. Averages over few listings are pulled toward the
        overall average, so a filter needs a consistent record to rank. Updates as you capture more.
      </p>
      {suggestions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
          Not enough data yet. Capture more listings (Run my searches, or browse Vinted with the extension) and suggestions appear here once filters match at least 6
          listings that score above average.
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          {suggestions.map((s, i) => {
            const tone = scoreTone(s.stats.avgScore);
            return (
              <Card key={s.name} className="flex flex-col p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-medium leading-tight">{s.name}</p>
                  <Badge variant="outline">#{i + 1}</Badge>
                </div>
                <dl className="mt-2 grid flex-1 grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  <dt className="text-muted-foreground">Avg. score</dt>
                  <dd className={cn("text-right font-medium tabular", tone === "positive" && "text-positive", tone === "warning" && "text-warning", tone === "negative" && "text-negative")}>
                    {Math.round(s.stats.avgScore)}
                  </dd>
                  <dt className="text-muted-foreground">Best score</dt>
                  <dd className="text-right tabular">{Math.round(s.stats.bestScore)}</dd>
                  <dt className="text-muted-foreground">Listings</dt>
                  <dd className="text-right tabular">{s.stats.matches}</dd>
                  <dt className="text-muted-foreground">Profitable</dt>
                  <dd className="text-right tabular">{s.stats.profitable}</dd>
                  <dt className="text-muted-foreground">Median price</dt>
                  <dd className="text-right tabular">{formatMoney(s.stats.medianPrice, { digits: 0 })}</dd>
                </dl>
                <Button size="sm" variant="secondary" className="mt-3 self-start" onClick={() => onUse(profileFromSuggestion(s, minProfit, colour(i)))}>
                  Use as profile
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      <div className="mb-2 mt-8 flex items-center gap-2">
        <Sparkles className="size-4 text-primary" />
        <h3 className="text-sm font-semibold">Niche templates</h3>
      </div>
      <p className="mb-3 max-w-3xl text-xs text-muted-foreground">
        Ready-to-run niches that resell well on Vinted, each with its own search, price range and profit requirements. Add one and click Run my searches; edit it any
        time. Starting points from general resale knowledge: the suggestions above are tuned to what you actually capture.
      </p>
      <TemplateGrid templates={PROFILE_TEMPLATES} colour={colour} onUse={onUse} />

      <div className="mb-2 mt-8 flex items-center gap-2">
        <Sparkles className="size-4 text-primary" />
        <h3 className="text-sm font-semibold">General templates</h3>
      </div>
      <p className="mb-3 max-w-3xl text-xs text-muted-foreground">
        Not tied to a brand or a search: they filter everything you capture with your other searches and your own browsing.
      </p>
      <TemplateGrid templates={GENERAL_TEMPLATES} colour={colour} onUse={onUse} />
    </>
  );
}
