import { Ban, Copy, FolderPlus, Plus, Trash2 } from "lucide-react";
import type { RuleCondition, RuleGroup, RuleNode, RuleOperator } from "@/types";
import { CONDITION_LABELS } from "@/types";
import { METRIC_GROUPS, METRICS, getMetric } from "@/services/rules/metrics";
import { OPERATOR_LABELS, operatorsFor } from "@/services/rules/evaluate";
import type { FilterOptions } from "@/hooks/useProducts";
import { newId } from "@/utils/id";
import { getCurrency } from "@/utils/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { NumberInput } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue, SimpleSelect } from "@/components/ui/select";
import { MultiSelect, TagInput } from "@/components/ui/multi-select";
import { Tooltip } from "@/components/ui/tooltip";

export function newCondition(metric = "favourites"): RuleCondition {
  const def = getMetric(metric);
  return { kind: "condition", id: newId("c"), metric, operator: def ? operatorsFor(def.type)[0] : "gt", value: undefined };
}

export function newGroup(combinator: "AND" | "OR" = "AND", children: RuleNode[] = []): RuleGroup {
  return { kind: "group", id: newId("g"), combinator, children };
}

function cloneNode(n: RuleNode): RuleNode {
  return n.kind === "condition" ? { ...n, id: newId("c") } : { ...n, id: newId("g"), children: n.children.map(cloneNode) };
}

function unitFor(type: string): string | undefined {
  if (type === "currency") return getCurrency();
  if (type === "percent") return "%";
  if (type === "hours") return "hours";
  return undefined;
}

function enumOptions(field: string | undefined, options: FilterOptions) {
  switch (field) {
    case "brand":
      return options.brands;
    case "category":
      return options.categories;
    case "subcategory":
      return options.subcategories;
    case "size":
      return options.sizes;
    case "colour":
      return options.colours;
    case "material":
      return options.materials;
    case "gender":
      return options.genders;
    case "location":
      return options.locations;
    case "status":
      return ["active", "reserved", "sold", "unavailable"].map((v) => ({ value: v, count: undefined }));
    case "condition":
      return Object.values(CONDITION_LABELS)
        .filter((l) => l !== "Unknown")
        .map((v) => ({ value: v, count: undefined }));
    default:
      return [];
  }
}

function ConditionEditor({ node, onChange, options }: { node: RuleCondition; onChange: (n: RuleCondition) => void; options: FilterOptions }) {
  const def = getMetric(node.metric);
  const type = def?.type ?? "number";
  const ops = operatorsFor(type);
  const needsValue = !["is_available", "is_unavailable", "is_true", "is_false"].includes(node.operator);
  const numeric = ["number", "currency", "percent", "hours"].includes(type);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={node.metric}
        onValueChange={(metric) => {
          const d = getMetric(metric);
          const nextOps = d ? operatorsFor(d.type) : ops;
          onChange({ ...node, metric, operator: nextOps.includes(node.operator) ? node.operator : nextOps[0], value: undefined, value2: undefined });
        }}
      >
        <SelectTrigger className="h-8 w-[230px] text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-96">
          {METRIC_GROUPS.map((g) => (
            <SelectGroup key={g}>
              <SelectLabel>{g}</SelectLabel>
              {METRICS.filter((m) => m.group === g).map((m) => (
                <SelectItem key={m.key} value={m.key} className="text-xs">
                  {m.label}
                </SelectItem>
              ))}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
      <SimpleSelect<RuleOperator>
        value={node.operator}
        onValueChange={(operator) => onChange({ ...node, operator })}
        options={ops.map((o) => ({ value: o, label: OPERATOR_LABELS[o] }))}
        className="h-8 w-[150px] text-xs"
      />
      {needsValue && numeric && (
        <>
          <NumberInput
            value={typeof node.value === "number" ? node.value : undefined}
            onValueChange={(v) => onChange({ ...node, value: v })}
            suffix={unitFor(type)}
            className="w-32 [&_input]:h-8 [&_input]:text-xs"
            placeholder="value"
          />
          {node.operator === "between" && (
            <>
              <span className="text-xs text-muted-foreground">and</span>
              <NumberInput value={node.value2} onValueChange={(v) => onChange({ ...node, value2: v })} suffix={unitFor(type)} className="w-32 [&_input]:h-8 [&_input]:text-xs" placeholder="value" />
            </>
          )}
        </>
      )}
      {needsValue && type === "text" && (
        <div className="min-w-56 flex-1">
          <TagInput value={Array.isArray(node.value) ? node.value : []} onChange={(v) => onChange({ ...node, value: v })} placeholder="Type words or phrases, press Enter" />
        </div>
      )}
      {needsValue && type === "enum" && (
        <div className="min-w-56 flex-1">
          <MultiSelect
            value={Array.isArray(node.value) ? node.value : []}
            onChange={(v) => onChange({ ...node, value: v })}
            options={enumOptions(def?.optionsField as string | undefined, options).map((o) => ({ value: o.value, count: o.count ?? undefined }))}
            placeholder="Choose values…"
            className="min-h-8"
          />
        </div>
      )}
      {def?.description && (
        <Tooltip content={def.description}>
          <span className="cursor-help text-[11px] text-muted-foreground underline decoration-dotted">info</span>
        </Tooltip>
      )}
    </div>
  );
}

export function RuleGroupEditor({
  group,
  onChange,
  onRemove,
  options,
  depth = 0,
}: {
  group: RuleGroup;
  onChange: (g: RuleGroup) => void;
  onRemove?: () => void;
  options: FilterOptions;
  depth?: number;
}) {
  const update = (i: number, n: RuleNode) => onChange({ ...group, children: group.children.map((c, j) => (j === i ? n : c)) });
  const remove = (i: number) => onChange({ ...group, children: group.children.filter((_, j) => j !== i) });
  const duplicate = (i: number) => onChange({ ...group, children: [...group.children.slice(0, i + 1), cloneNode(group.children[i]), ...group.children.slice(i + 1)] });

  return (
    <div className={cn("rounded-lg border border-border", depth === 0 ? "bg-subtle" : "bg-card", group.negate && "border-warning/40")}>
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2">
        <div className="flex rounded-md border border-border p-0.5">
          {(["AND", "OR"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onChange({ ...group, combinator: c })}
              className={cn("rounded px-2 py-0.5 text-[11px] font-semibold cursor-pointer", group.combinator === c ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {c}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">{group.combinator === "AND" ? "All of these must be true" : "At least one must be true"}</span>
        <Tooltip content="NOT: invert this whole group">
          <button
            type="button"
            onClick={() => onChange({ ...group, negate: !group.negate })}
            className={cn("ml-1 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold cursor-pointer", group.negate ? "border-warning/40 bg-warning/10 text-warning" : "border-border text-muted-foreground")}
          >
            <Ban className="size-3" /> NOT
          </button>
        </Tooltip>
        <div className="ml-auto flex gap-1">
          <Button type="button" size="xs" variant="ghost" onClick={() => onChange({ ...group, children: [...group.children, newCondition()] })}>
            <Plus /> Condition
          </Button>
          {depth < 3 && (
            <Button type="button" size="xs" variant="ghost" onClick={() => onChange({ ...group, children: [...group.children, newGroup(group.combinator === "AND" ? "OR" : "AND", [newCondition()])] })}>
              <FolderPlus /> Group
            </Button>
          )}
          {onRemove && (
            <Button type="button" size="xs" variant="ghost" onClick={onRemove} aria-label="Remove group">
              <Trash2 />
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-2 p-3">
        {group.children.length === 0 && <p className="text-xs text-muted-foreground">No conditions: this group always matches. Add a condition to start.</p>}
        {group.children.map((child, i) => (
          <div key={child.id} className="flex items-start gap-2">
            <span className="mt-2 w-9 shrink-0 text-right text-[10px] font-semibold text-muted-foreground">{i === 0 ? "IF" : group.combinator}</span>
            {child.kind === "group" ? (
              <div className="flex-1">
                <RuleGroupEditor group={child} onChange={(g) => update(i, g)} onRemove={() => remove(i)} options={options} depth={depth + 1} />
              </div>
            ) : (
              <div className="flex flex-1 items-start gap-1.5 rounded-md border border-border bg-card p-2">
                <Tooltip content="NOT: invert this condition">
                  <button
                    type="button"
                    onClick={() => update(i, { ...child, negate: !child.negate })}
                    className={cn("mt-1 rounded border px-1 py-0.5 text-[10px] font-semibold cursor-pointer", child.negate ? "border-warning/40 bg-warning/10 text-warning" : "border-border text-muted-foreground/60")}
                  >
                    NOT
                  </button>
                </Tooltip>
                <div className="flex-1">
                  <ConditionEditor node={child} onChange={(n) => update(i, n)} options={options} />
                </div>
                <Button type="button" size="icon-sm" variant="ghost" onClick={() => duplicate(i)} aria-label="Duplicate condition">
                  <Copy />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" onClick={() => remove(i)} aria-label="Remove condition">
                  <Trash2 />
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Human-readable one-line summary of a rule tree. */
export function describeNode(n: RuleNode): string {
  if (n.kind === "condition") {
    const def = getMetric(n.metric);
    const label = def?.label ?? n.metric;
    const unit = def?.type === "percent" ? "%" : def?.type === "hours" ? "h" : "";
    let v = "";
    if (Array.isArray(n.value)) v = n.value.join(", ");
    else if (n.value != null) v = `${n.value}${unit}`;
    if (n.operator === "between") v = `${n.value}${unit}–${n.value2}${unit}`;
    const s = `${label} ${OPERATOR_LABELS[n.operator]}${v ? ` ${v}` : ""}`;
    return n.negate ? `NOT (${s})` : s;
  }
  if (n.children.length === 0) return "always";
  const inner = n.children.map(describeNode).join(` ${n.combinator} `);
  const s = n.children.length > 1 ? `(${inner})` : inner;
  return n.negate ? `NOT ${s}` : s;
}
