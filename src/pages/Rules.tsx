import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Bell, Flame, Pencil, Plus, Sparkles, Trash2, Workflow } from "lucide-react";
import type { CustomRule, RuleCondition, RuleGroup } from "@/types";
import { db, patchRule } from "@/database/db";
import { useFilterOptions, useRows } from "@/hooks/useProducts";
import { evaluateRule, validateNode, countConditions } from "@/services/rules/evaluate";
import { scanner } from "@/services/scanner/scanner";
import { newId } from "@/utils/id";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { SimpleSelect } from "@/components/ui/select";
import { ConfirmDialog, EmptyState, useToast } from "@/components/ui/feedback";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/dashboard/StatCard";
import { describeNode, newGroup, RuleGroupEditor } from "@/components/rules/RuleBuilder";

const c = (metric: string, operator: RuleCondition["operator"], value?: RuleCondition["value"], value2?: number): RuleCondition => ({
  kind: "condition",
  id: newId("c"),
  metric,
  operator,
  value,
  value2,
});

/** Starting points: structures only, the user edits values before saving. */
const TEMPLATES: Array<{ name: string; description: string; root: () => RuleGroup; actions: CustomRule["actions"] }> = [
  {
    name: "Fresh, popular & profitable",
    description: "Listed in the last 24h, 20+ favourites, under €30, ≥ €15 net profit and strong selling likelihood.",
    root: () => newGroup("AND", [c("listing_age_hours", "lt", 24), c("favourites", "gt", 20), c("price", "lt", 30), c("net_profit", "gt", 15), c("selling_likelihood", "gt", 70)]),
    actions: { markHighPriority: true, addToOpportunities: true, notify: true },
  },
  {
    name: "Deep discount vs. market",
    description: "Priced at least 30% below comparable listings with at least 5 comparables.",
    root: () => newGroup("AND", [c("discount_vs_market", "gte", 30), c("comparable_count", "gte", 5)]),
    actions: { markHighPriority: false, addToOpportunities: true, notify: true },
  },
  {
    name: "Verified momentum",
    description: "Gained 15+ favourites in 24h OR 5+ in the last 2h (verified from observations).",
    root: () => newGroup("OR", [c("favourites_gained_24h", "gt", 15), c("favourites_gained_2h", "gt", 5)]),
    actions: { markHighPriority: true, addToOpportunities: true, notify: true },
  },
  {
    name: "Price cut on a desirable item",
    description: "Price reduced by 15%+ and 10+ favourites, excluding damaged items.",
    root: () =>
      newGroup("AND", [c("price_drop", "gte", 15), c("favourites", "gte", 10), { ...c("keywords", "contains", ["damaged", "stain", "hole", "defect"]), negate: true }]),
    actions: { markHighPriority: false, addToOpportunities: true, notify: true },
  },
];

function blankRule(): CustomRule {
  const now = Date.now();
  return {
    id: newId("rule"),
    name: "New rule",
    description: "",
    enabled: true,
    root: newGroup("AND", []),
    actions: { markHighPriority: false, addToOpportunities: true, notify: true },
    createdAt: now,
    updatedAt: now,
  };
}

export default function Rules() {
  const rules = useLiveQuery(() => db.rules.orderBy("createdAt").toArray(), [], []);
  const profiles = useLiveQuery(() => db.profiles.orderBy("createdAt").toArray(), [], []);
  const { rows } = useRows();
  const options = useFilterOptions();
  const toast = useToast();
  const [editing, setEditing] = useState<CustomRule | null>(null);
  const [deleting, setDeleting] = useState<CustomRule | null>(null);

  const preview = useMemo(() => {
    if (!editing) return null;
    let matched = 0;
    let unknown = 0;
    const now = Date.now();
    for (const r of rows) {
      if (r.analysis.excluded) continue;
      if (editing.profileId && !r.analysis.matchedProfileIds.includes(editing.profileId)) continue;
      const res = evaluateRule(editing, { product: r.product, analysis: r.analysis, now });
      if (res.result === true) matched++;
      else if (res.result === "unknown") unknown++;
    }
    return { matched, unknown };
  }, [editing, rows]);

  const counts = (id: string) => ({
    matched: rows.filter((r) => r.analysis.matchedRuleIds.includes(id)).length,
    unknown: rows.filter((r) => r.analysis.undeterminedRuleIds.includes(id)).length,
  });

  const save = async () => {
    if (!editing) return;
    const problems = validateNode(editing.root);
    if (problems.length) {
      toast({ tone: "error", title: "Rule is incomplete", body: problems.slice(0, 3).join(" ") });
      return;
    }
    await db.rules.put({ ...editing, name: editing.name.trim() || "Untitled rule", updatedAt: Date.now() });
    setEditing(null);
    toast({ tone: "success", title: "Rule saved", body: "Re-analysing all products…" });
    scanner.requestAnalysis("settings", 50);
  };

  return (
    <>
      <PageHeader
        title="Custom Rules"
        description="Build conditions with AND / OR / NOT and nested groups over any metric, then flag, prioritise and get notified about matching listings. Metrics that cannot be verified are treated as unknown: they never count as a match."
        actions={
          <Button onClick={() => setEditing(blankRule())}>
            <Plus /> New rule
          </Button>
        }
      />

      {rules.length === 0 ? (
        <>
          <EmptyState icon={Workflow} title="No custom rules yet">
            Start from a template below or create a rule from scratch.
          </EmptyState>
        </>
      ) : (
        <div className="flex flex-col gap-2">
          {rules.map((rule) => {
            const n = counts(rule.id);
            const profile = profiles.find((p) => p.id === rule.profileId);
            return (
              <Card key={rule.id} className="flex flex-wrap items-center gap-3 p-3.5">
                <Switch
                  checked={rule.enabled}
                  onCheckedChange={async (v) => {
                    await patchRule(rule.id, { enabled: v });
                    scanner.requestAnalysis("settings", 50);
                  }}
                  aria-label="Enable rule"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{rule.name}</p>
                    {rule.actions.markHighPriority && (
                      <Badge variant="warning">
                        <Flame /> High priority
                      </Badge>
                    )}
                    {rule.actions.addToOpportunities && (
                      <Badge variant="info">
                        <Sparkles /> Opportunities
                      </Badge>
                    )}
                    {rule.actions.notify && (
                      <Badge>
                        <Bell /> Notify
                      </Badge>
                    )}
                    {profile && <Badge variant="outline">Profile: {profile.name}</Badge>}
                  </div>
                  <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground" title={describeNode(rule.root)}>
                    {describeNode(rule.root)}
                  </p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-medium tabular">{rule.enabled ? `${n.matched} matching` : "disabled"}</p>
                  {rule.enabled && n.unknown > 0 && <p className="text-muted-foreground tabular">{n.unknown} undetermined (missing data)</p>}
                </div>
                <div className="flex gap-1">
                  <Button size="icon-sm" variant="ghost" onClick={() => setEditing(structuredClone(rule))} aria-label="Edit rule">
                    <Pencil />
                  </Button>
                  <Button size="icon-sm" variant="ghost" onClick={() => setDeleting(rule)} aria-label="Delete rule">
                    <Trash2 />
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <h3 className="mb-2 mt-8 text-sm font-semibold">Templates</h3>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {TEMPLATES.map((t) => (
          <Card key={t.name} className="flex flex-col p-3.5">
            <p className="text-sm font-medium">{t.name}</p>
            <p className="mt-1 flex-1 text-xs text-muted-foreground">{t.description}</p>
            <Button size="sm" variant="secondary" className="mt-3 self-start" onClick={() => setEditing({ ...blankRule(), name: t.name, description: t.description, root: t.root(), actions: t.actions })}>
              Use template
            </Button>
          </Card>
        ))}
      </div>

      <Dialog open={editing != null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <DialogContent wide>
            <DialogHeader>
              <DialogTitle>{rules.some((r) => r.id === editing.id) ? "Edit rule" : "New rule"}</DialogTitle>
              <DialogDescription>
                {countConditions(editing.root)} condition(s) · live preview: <span className="font-medium text-foreground">{preview?.matched ?? 0} products match</span>
                {preview && preview.unknown > 0 && `, ${preview.unknown} undetermined due to missing data`}
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="flex flex-col gap-4">
              <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                <Field label="Name">
                  <Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                </Field>
                <Field label="Applies to" hint="Restrict to products matching a profile.">
                  <SimpleSelect
                    value={editing.profileId ?? "all"}
                    onValueChange={(v) => setEditing({ ...editing, profileId: v === "all" ? undefined : v })}
                    options={[{ value: "all", label: "All products" }, ...profiles.map((p) => ({ value: p.id, label: p.name }))]}
                  />
                </Field>
              </div>
              <Field label="Description (optional)">
                <Textarea value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="min-h-14" />
              </Field>
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Conditions</p>
                <RuleGroupEditor group={editing.root} onChange={(root) => setEditing({ ...editing, root })} options={options} />
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Then</p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(
                    [
                      ["markHighPriority", "Mark as high priority", Flame],
                      ["addToOpportunities", "Add to opportunities", Sparkles],
                      ["notify", "Notify in app (first match)", Bell],
                    ] as const
                  ).map(([key, label, Icon]) => (
                    <label key={key} className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-border p-2.5 text-sm">
                      <span className="flex items-center gap-2">
                        <Icon className="size-4 text-muted-foreground" /> {label}
                      </span>
                      <Switch checked={editing.actions[key]} onCheckedChange={(v) => setEditing({ ...editing, actions: { ...editing.actions, [key]: v } })} />
                    </label>
                  ))}
                </div>
              </div>
            </DialogBody>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button onClick={() => void save()}>Save rule</Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      <ConfirmDialog
        open={deleting != null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Delete rule?"
        description={`“${deleting?.name}” will be removed. Existing notifications are kept.`}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleting) return;
          await db.rules.delete(deleting.id);
          await db.ruleMatches.where("ruleId").equals(deleting.id).delete();
          scanner.requestAnalysis("settings", 50);
        }}
      />
    </>
  );
}
