import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { Copy, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import type { OpportunityWeights, ProductCondition, ProfileFilters, SearchProfile, SortMode } from "@/types";
import { CONDITION_LABELS } from "@/types";
import { db, patchProfile } from "@/database/db";
import { createProfile, PROFILE_COLOURS } from "@/config/defaults";
import { useFilterOptions, useRows } from "@/hooks/useProducts";
import { useSettings } from "@/hooks/useSettings";
import { matchProfile } from "@/services/rules/profiles";
import { validateNode } from "@/services/rules/evaluate";
import { reweight } from "@/services/analysis/engine";
import { SORT_LABELS } from "@/services/ranking/sort";
import { scanner } from "@/services/scanner/scanner";
import { newId } from "@/utils/id";
import { formatMoney, formatPct } from "@/utils/format";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, NumberInput } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { SimpleSelect } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MultiSelect, TagInput } from "@/components/ui/multi-select";
import { ConfirmDialog, EmptyState, useToast } from "@/components/ui/feedback";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/dashboard/StatCard";
import { describeNode, RuleGroupEditor } from "@/components/rules/RuleBuilder";
import { ProfileSearchLink } from "@/components/extension/FindOnVinted";
import { ProfileTemplates } from "@/components/profiles/ProfileTemplates";
import { searchTextFor } from "@/services/extension/vinted";
import { WeightsEditor } from "@/components/rules/WeightsEditor";

function filterSummary(f: ProfileFilters): string[] {
  const out: string[] = [];
  if (f.searchText?.trim()) out.push(`search “${f.searchText.trim()}”`);
  if (f.keywords.length) out.push(`“${f.keywords.join("”, “")}”`);
  if (f.brands.length) out.push(f.brands.join(", "));
  if (f.categories.length) out.push(f.categories.join(", "));
  if (f.sizes.length) out.push(`size ${f.sizes.join("/")}`);
  if (f.conditions.length) out.push(f.conditions.map((c) => CONDITION_LABELS[c]).join("/"));
  if (f.priceMin != null || f.priceMax != null) out.push(`${f.priceMin != null ? formatMoney(f.priceMin, { digits: 0 }) : "any"}–${f.priceMax != null ? formatMoney(f.priceMax, { digits: 0 }) : "any"}`);
  if (f.maxListingAgeHours != null) out.push(`≤ ${f.maxListingAgeHours}h old`);
  if (f.excludeKeywords.length) out.push(`excl. ${f.excludeKeywords.join(", ")}`);
  return out;
}

export default function Profiles() {
  const profiles = useLiveQuery(() => db.profiles.orderBy("createdAt").toArray(), [], []);
  const { rows } = useRows();
  const { settings } = useSettings();
  const options = useFilterOptions();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<SearchProfile | null>(null);
  const [deleting, setDeleting] = useState<SearchProfile | null>(null);

  useEffect(() => {
    const id = params.get("edit");
    if (id && profiles.length) {
      const p = profiles.find((x) => x.id === id);
      if (p) setEditing(structuredClone(p));
      setParams({}, { replace: true });
    }
  }, [params, profiles, setParams]);

  const preview = useMemo(() => {
    if (!editing) return null;
    const now = Date.now();
    let matched = 0;
    let unknown = 0;
    for (const r of rows) {
      if (r.analysis.excluded) continue;
      const analysis = editing.weightsOverride ? reweight(r.analysis, editing.weightsOverride, settings) : r.analysis;
      const res = matchProfile(editing, { product: r.product, analysis, now }, r.product.shippingPrice ?? settings.profit.inboundShipping);
      if (res === true) matched++;
      else if (res === "unknown") unknown++;
    }
    return { matched, unknown };
  }, [editing, rows, settings]);

  const setF = <K extends keyof ProfileFilters>(k: K, v: ProfileFilters[K]) => editing && setEditing({ ...editing, filters: { ...editing.filters, [k]: v } });
  const setR = (k: keyof SearchProfile["requirements"], v: number | undefined) => editing && setEditing({ ...editing, requirements: { ...editing.requirements, [k]: v } });

  const save = async () => {
    if (!editing) return;
    const problems = validateNode(editing.advanced);
    if (problems.length) {
      toast({ tone: "error", title: "Advanced conditions are incomplete", body: problems.slice(0, 3).join(" ") });
      return;
    }
    const f = editing.filters;
    if (f.priceMin != null && f.priceMax != null && f.priceMin > f.priceMax) {
      toast({ tone: "error", title: "Minimum price is above maximum price" });
      return;
    }
    await db.profiles.put({ ...editing, name: editing.name.trim() || "Untitled profile", updatedAt: Date.now() });
    setEditing(null);
    toast({ tone: "success", title: "Profile saved" });
    scanner.requestAnalysis("settings", 50);
  };

  const pct = (v: number | undefined) => (v == null ? undefined : Math.round(v * 1000) / 10);

  return (
    <>
      <PageHeader
        title="Search Profiles"
        description="Independent scanning profiles. Each has its own filters, advanced conditions, profit requirements and ranking preferences, and several can be active at once."
        actions={
          <Button onClick={() => setEditing(createProfile({ colour: PROFILE_COLOURS[profiles.length % PROFILE_COLOURS.length] }))}>
            <Plus /> New profile
          </Button>
        }
      />

      {profiles.length === 0 ? (
        <EmptyState
          icon={SlidersHorizontal}
          title="No search profiles"
          action={
            <Button onClick={() => setEditing(createProfile())}>
              <Plus /> Create your first profile
            </Button>
          }
        >
          A profile describes what you are hunting for, e.g. “Levi's 501, W30–W34, under €25, ≥ €12 profit”. Filter values are suggested from your imported data, and
          you can type any other value.
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {profiles.map((p) => {
            const matched = rows.filter((r) => r.analysis.matchedProfileIds.includes(p.id) && !r.analysis.excluded);
            const best = matched.reduce<number | null>((m, r) => (r.analysis.opportunity.value != null && (m == null || r.analysis.opportunity.value > m) ? r.analysis.opportunity.value : m), null);
            const summary = filterSummary(p.filters);
            return (
              <Card key={p.id} className={cn("flex flex-col p-4", !p.active && "opacity-70")}>
                <div className="flex items-start gap-2.5">
                  <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: p.colour }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    <p className="text-xs text-muted-foreground">Sort: {SORT_LABELS[p.sortMode]}</p>
                  </div>
                  <Switch
                    checked={p.active}
                    onCheckedChange={async (v) => {
                      await patchProfile(p.id, { active: v });
                      scanner.requestAnalysis("settings", 50);
                    }}
                    aria-label="Active"
                  />
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {summary.length === 0 && <Badge variant="outline">No basic filters</Badge>}
                  {summary.map((s) => (
                    <Badge key={s} variant="outline" className="max-w-full truncate">
                      {s}
                    </Badge>
                  ))}
                  {p.advanced.children.length > 0 && (
                    <Badge variant="info" title={describeNode(p.advanced)}>
                      + {p.advanced.children.length} advanced
                    </Badge>
                  )}
                  {p.weightsOverride && <Badge variant="warning">Custom weights</Badge>}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs">
                  <div>
                    <p className="text-muted-foreground">Matches</p>
                    <p className="text-base font-semibold tabular">{p.active ? matched.length : "—"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Best score</p>
                    <p className="text-base font-semibold tabular">{p.active && best != null ? Math.round(best) : "—"}</p>
                  </div>
                </div>
                <div className="mt-3 flex gap-1">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(structuredClone(p))}>
                    <Pencil /> Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => {
                      const now = Date.now();
                      await db.profiles.put({ ...structuredClone(p), id: newId("prf"), name: `${p.name} (copy)`, createdAt: now, updatedAt: now });
                      scanner.requestAnalysis("settings", 50);
                    }}
                  >
                    <Copy /> Duplicate
                  </Button>
                  <ProfileSearchLink filters={p.filters} />
                  <Button size="icon-sm" variant="ghost" className="ml-auto" onClick={() => setDeleting(p)} aria-label="Delete">
                    <Trash2 />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <ProfileTemplates rows={rows} minProfit={settings.profit.minProfit} shippingDefault={settings.profit.inboundShipping} profileCount={profiles.length} onUse={setEditing} />

      <Dialog open={editing != null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent wide>
            <DialogHeader>
              <DialogTitle>{profiles.some((p) => p.id === editing.id) ? "Edit profile" : "New profile"}</DialogTitle>
              <DialogDescription>
                Live preview: <span className="font-medium text-foreground">{preview?.matched ?? 0} products match</span>
                {preview && preview.unknown > 0 && ` · ${preview.unknown} undetermined (advanced conditions need data that is missing)`}
              </DialogDescription>
            </DialogHeader>
            <DialogBody>
              <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
                <Field label="Name">
                  <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                </Field>
                <Field label="Colour">
                  <div className="flex h-9 items-center gap-1">
                    {PROFILE_COLOURS.map((col) => (
                      <button
                        key={col}
                        type="button"
                        onClick={() => setEditing({ ...editing, colour: col })}
                        className={cn("size-5 rounded-full border-2 cursor-pointer", editing.colour === col ? "border-foreground" : "border-transparent")}
                        style={{ background: col }}
                        aria-label={`Colour ${col}`}
                      />
                    ))}
                  </div>
                </Field>
                <Field label="Active">
                  <div className="flex h-9 items-center">
                    <Switch checked={editing.active} onCheckedChange={(v) => setEditing({ ...editing, active: v })} />
                  </div>
                </Field>
              </div>
              <Tabs defaultValue="filters">
                <TabsList>
                  <TabsTrigger value="filters">Filters</TabsTrigger>
                  <TabsTrigger value="advanced">Advanced rules</TabsTrigger>
                  <TabsTrigger value="requirements">Profit requirements</TabsTrigger>
                  <TabsTrigger value="ranking">Ranking</TabsTrigger>
                </TabsList>
                <TabsContent value="filters" className="grid gap-3 md:grid-cols-2">
                  <Field
                    label="Vinted search text"
                    className="md:col-span-2"
                    hint="What Run my searches types into Vinted's search box. Leave empty to use the keywords (plus the brand, if there is exactly one). The filters below are applied to what is captured."
                  >
                    <Input
                      value={editing.filters.searchText ?? ""}
                      onChange={(e) => setF("searchText", e.target.value || undefined)}
                      placeholder={searchTextFor(editing.filters) || "e.g. levis 501"}
                    />
                  </Field>
                  <Field label="Keywords (any)" hint="Matches title, description or brand.">
                    <TagInput value={editing.filters.keywords} onChange={(v) => setF("keywords", v)} placeholder="e.g. 501, vintage" />
                  </Field>
                  <Field label="Exclude keywords">
                    <TagInput value={editing.filters.excludeKeywords} onChange={(v) => setF("excludeKeywords", v)} placeholder="e.g. damaged, replica" />
                  </Field>
                  <Field label="Brands">
                    <MultiSelect value={editing.filters.brands} onChange={(v) => setF("brands", v)} options={options.brands} />
                  </Field>
                  <Field label="Categories">
                    <MultiSelect value={editing.filters.categories} onChange={(v) => setF("categories", v)} options={options.categories} />
                  </Field>
                  <Field label="Subcategories">
                    <MultiSelect value={editing.filters.subcategories} onChange={(v) => setF("subcategories", v)} options={options.subcategories} />
                  </Field>
                  <Field label="Gender / department">
                    <MultiSelect value={editing.filters.genders} onChange={(v) => setF("genders", v)} options={options.genders} />
                  </Field>
                  <Field label="Sizes">
                    <MultiSelect value={editing.filters.sizes} onChange={(v) => setF("sizes", v)} options={options.sizes} />
                  </Field>
                  <Field label="Colours">
                    <MultiSelect value={editing.filters.colours} onChange={(v) => setF("colours", v)} options={options.colours} />
                  </Field>
                  <Field label="Materials" hint="Only listings whose source provides a material can match.">
                    <MultiSelect value={editing.filters.materials} onChange={(v) => setF("materials", v)} options={options.materials} />
                  </Field>
                  <Field label="Locations" hint="Matches city or country text.">
                    <MultiSelect value={editing.filters.locations} onChange={(v) => setF("locations", v)} options={options.locations} />
                  </Field>
                  <Field label="Price range">
                    <div className="flex items-center gap-2">
                      <NumberInput value={editing.filters.priceMin} onValueChange={(v) => setF("priceMin", v)} placeholder="Min" suffix={settings.general.currency} />
                      <span className="text-muted-foreground">–</span>
                      <NumberInput value={editing.filters.priceMax} onValueChange={(v) => setF("priceMax", v)} placeholder="Max" suffix={settings.general.currency} />
                    </div>
                  </Field>
                  <div className="grid grid-cols-2 gap-2">
                    <Field label="Max. shipping" hint="Uses your default when the listing doesn't state it.">
                      <NumberInput value={editing.filters.maxShipping} onValueChange={(v) => setF("maxShipping", v)} suffix={settings.general.currency} />
                    </Field>
                    <Field label="Max. listing age" hint="Requires a listing date.">
                      <NumberInput value={editing.filters.maxListingAgeHours} onValueChange={(v) => setF("maxListingAgeHours", v)} suffix="hours" />
                    </Field>
                  </div>
                  <Field label="Condition" className="md:col-span-2">
                    <div className="flex flex-wrap gap-3">
                      {(Object.keys(CONDITION_LABELS) as ProductCondition[])
                        .filter((c) => c !== "unknown")
                        .map((c) => (
                          <label key={c} className="flex cursor-pointer items-center gap-2 text-sm">
                            <Checkbox
                              checked={editing.filters.conditions.includes(c)}
                              onCheckedChange={(v) => setF("conditions", v ? [...editing.filters.conditions, c] : editing.filters.conditions.filter((x) => x !== c))}
                            />
                            {CONDITION_LABELS[c]}
                          </label>
                        ))}
                    </div>
                  </Field>
                </TabsContent>
                <TabsContent value="advanced">
                  <p className="mb-3 text-xs text-muted-foreground">Extra conditions on any metric (demand, history, profit, competition…). A product matches only if they evaluate to true.</p>
                  <RuleGroupEditor group={editing.advanced} onChange={(advanced) => setEditing({ ...editing, advanced })} options={options} />
                </TabsContent>
                <TabsContent value="requirements" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <Field label="Min. estimated net profit">
                    <NumberInput value={editing.requirements.minNetProfit} onValueChange={(v) => setR("minNetProfit", v)} suffix={settings.general.currency} placeholder="none" />
                  </Field>
                  <Field label="Min. profit margin">
                    <NumberInput value={pct(editing.requirements.minMargin)} onValueChange={(v) => setR("minMargin", v == null ? undefined : v / 100)} suffix="%" placeholder="none" />
                  </Field>
                  <Field label="Min. ROI">
                    <NumberInput value={pct(editing.requirements.minRoi)} onValueChange={(v) => setR("minRoi", v == null ? undefined : v / 100)} suffix="%" placeholder="none" />
                  </Field>
                  <Field label="Min. selling likelihood">
                    <NumberInput value={editing.requirements.minSellingLikelihood} onValueChange={(v) => setR("minSellingLikelihood", v)} suffix="/100" placeholder="none" />
                  </Field>
                  <Field label="Min. opportunity score">
                    <NumberInput value={editing.requirements.minOpportunity} onValueChange={(v) => setR("minOpportunity", v)} suffix="/100" placeholder="none" />
                  </Field>
                  <p className="text-[11px] text-muted-foreground sm:col-span-2 lg:col-span-3">
                    Products without a resale estimate cannot meet a profit requirement. Current global defaults: min profit {formatMoney(settings.profit.minProfit)}, min margin{" "}
                    {formatPct(settings.profit.minMargin)}.
                  </p>
                </TabsContent>
                <TabsContent value="ranking" className="flex flex-col gap-4">
                  <Field label="Default sort for this profile" className="max-w-xs">
                    <SimpleSelect<SortMode>
                      value={editing.sortMode}
                      onValueChange={(sortMode) => setEditing({ ...editing, sortMode })}
                      options={(Object.keys(SORT_LABELS) as SortMode[]).map((k) => ({ value: k, label: SORT_LABELS[k] }))}
                    />
                  </Field>
                  <label className="flex items-center gap-3 text-sm">
                    <Switch
                      checked={editing.weightsOverride != null}
                      onCheckedChange={(v) => setEditing({ ...editing, weightsOverride: v ? { ...settings.ranking.weights } : undefined })}
                    />
                    Use custom opportunity weights for this profile
                  </label>
                  {editing.weightsOverride && (
                    <WeightsEditor weights={editing.weightsOverride} onChange={(w: OpportunityWeights) => setEditing({ ...editing, weightsOverride: w })} />
                  )}
                </TabsContent>
              </Tabs>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button onClick={() => void save()}>Save profile</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <ConfirmDialog
        open={deleting != null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete profile?"
        description={`“${deleting?.name}” will be removed. Rules scoped to it will apply to no products until re-scoped.`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          await db.profiles.delete(deleting.id);
          scanner.requestAnalysis("settings", 50);
        }}
      />
    </>
  );
}
