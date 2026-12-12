import type { CustomRule, MetricType, RuleCondition, RuleEvaluation, RuleGroup, RuleNode, RuleOperator, Tri } from "@/types";
import { containsPhrase, equalsLoose, tokenize } from "@/utils/text";
import { getMetric, type MetricContext, type MetricValue } from "./metrics";

export const OPERATOR_LABELS: Record<RuleOperator, string> = {
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  eq: "=",
  between: "between",
  contains: "contains",
  not_contains: "does not contain",
  equals: "is",
  in: "is any of",
  not_in: "is none of",
  matches_any_word: "contains any word of",
  is_available: "is available",
  is_unavailable: "is unavailable",
  is_true: "is true",
  is_false: "is false",
};

export function operatorsFor(type: MetricType): RuleOperator[] {
  switch (type) {
    case "number":
    case "currency":
    case "percent":
    case "hours":
      return ["gt", "gte", "lt", "lte", "eq", "between", "is_available", "is_unavailable"];
    case "text":
      return ["contains", "not_contains", "matches_any_word", "is_available", "is_unavailable"];
    case "enum":
      return ["in", "not_in", "equals", "contains", "is_available", "is_unavailable"];
    case "boolean":
      return ["is_true", "is_false", "is_available", "is_unavailable"];
  }
}

const not = (t: Tri): Tri => (t === "unknown" ? "unknown" : !t);

function asList(v: RuleCondition["value"]): string[] {
  if (Array.isArray(v)) return v;
  if (typeof v === "string") return v.split(",").map((s) => s.trim()).filter(Boolean);
  if (typeof v === "number") return [String(v)];
  return [];
}

function compareNumber(op: RuleOperator, actual: number, value: number | undefined, value2: number | undefined): boolean {
  if (value == null || !Number.isFinite(value)) return false;
  switch (op) {
    case "gt":
      return actual > value;
    case "gte":
      return actual >= value;
    case "lt":
      return actual < value;
    case "lte":
      return actual <= value;
    case "eq":
      return Math.abs(actual - value) < 1e-9;
    case "between": {
      if (value2 == null) return false;
      const lo = Math.min(value, value2);
      const hi = Math.max(value, value2);
      return actual >= lo && actual <= hi;
    }
    default:
      return false;
  }
}

function compareText(op: RuleOperator, actual: string, cond: RuleCondition): boolean {
  const list = asList(cond.value);
  switch (op) {
    case "contains":
      return list.some((v) => containsPhrase(actual, v));
    case "not_contains":
      return !list.some((v) => containsPhrase(actual, v));
    case "matches_any_word": {
      const words = new Set(tokenize(actual));
      return list.flatMap((v) => tokenize(v)).some((w) => words.has(w));
    }
    case "equals":
      return list.length > 0 && equalsLoose(actual, list[0]);
    case "in":
      return list.some((v) => equalsLoose(actual, v));
    case "not_in":
      return !list.some((v) => equalsLoose(actual, v));
    default:
      return false;
  }
}

/** Evaluates a single condition with three-valued logic. */
export function evaluateCondition(cond: RuleCondition, ctx: MetricContext): RuleEvaluation {
  const def = getMetric(cond.metric);
  if (!def) return { result: "unknown", missingMetrics: [cond.metric] };
  const m = def.get(ctx);
  const available = m.provenance !== "unavailable" && m.value != null;
  let result: Tri;
  if (cond.operator === "is_available") result = available;
  else if (cond.operator === "is_unavailable") result = !available;
  else if (!available) return { result: "unknown", missingMetrics: [def.key] };
  else {
    const v: MetricValue = m.value as MetricValue;
    if (cond.operator === "is_true") result = v === true;
    else if (cond.operator === "is_false") result = v === false;
    else if (typeof v === "number") {
      // Percent metrics are stored as fractions; rule values are whole percents.
      const actual = def.type === "percent" ? v * 100 : v;
      result = compareNumber(cond.operator, actual, typeof cond.value === "number" ? cond.value : Number(cond.value), cond.value2);
    } else result = compareText(cond.operator, String(v), cond);
  }
  return { result: cond.negate ? not(result) : result, missingMetrics: [] };
}

/**
 * Kleene three-valued logic:
 *   AND → false if any child is false; unknown if any is unknown; else true.
 *   OR  → true if any child is true; unknown if any is unknown; else false.
 *   NOT → swaps true/false; unknown stays unknown.
 * An empty group is true (no constraints).
 */
export function evaluateNode(node: RuleNode, ctx: MetricContext): RuleEvaluation {
  if (node.kind === "condition") return evaluateCondition(node, ctx);
  return evaluateGroup(node, ctx);
}

export function evaluateGroup(group: RuleGroup, ctx: MetricContext): RuleEvaluation {
  const missing = new Set<string>();
  let result: Tri;
  if (group.children.length === 0) result = true;
  else {
    const results = group.children.map((c) => {
      const r = evaluateNode(c, ctx);
      r.missingMetrics.forEach((m) => missing.add(m));
      return r.result;
    });
    if (group.combinator === "AND") result = results.includes(false) ? false : results.includes("unknown") ? "unknown" : true;
    else result = results.includes(true) ? true : results.includes("unknown") ? "unknown" : false;
  }
  if (result !== "unknown") missing.clear();
  return { result: group.negate ? not(result) : result, missingMetrics: [...missing] };
}

export function evaluateRule(rule: CustomRule, ctx: MetricContext): RuleEvaluation {
  return evaluateGroup(rule.root, ctx);
}

export function countConditions(node: RuleNode): number {
  return node.kind === "condition" ? 1 : node.children.reduce((a, c) => a + countConditions(c), 0);
}

/** Validation for the builder: returns a list of problems (empty = valid). */
export function validateNode(node: RuleNode, path = "Rule"): string[] {
  if (node.kind === "group") return node.children.flatMap((c, i) => validateNode(c, `${path} › ${i + 1}`));
  const def = getMetric(node.metric);
  if (!def) return [`${path}: choose a metric.`];
  const ops = operatorsFor(def.type);
  if (!ops.includes(node.operator)) return [`${path}: operator not valid for ${def.label}.`];
  if (node.operator === "is_available" || node.operator === "is_unavailable" || node.operator === "is_true" || node.operator === "is_false") return [];
  if (["gt", "gte", "lt", "lte", "eq", "between"].includes(node.operator)) {
    if (typeof node.value !== "number" || !Number.isFinite(node.value)) return [`${path}: enter a number for ${def.label}.`];
    if (node.operator === "between" && (node.value2 == null || !Number.isFinite(node.value2))) return [`${path}: enter both bounds.`];
    return [];
  }
  if (asList(node.value).length === 0) return [`${path}: enter at least one value for ${def.label}.`];
  return [];
}
